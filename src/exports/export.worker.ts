import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { pgCode } from '../common/concurrency';
import type { AppConfig } from '../config/app-config';
import { TenantTransaction } from '../database/tenant-transaction.service';
import { Logger, errorCode } from '../observability/logging';
import { Metrics } from '../observability/metrics';
import type { Period } from '../periods/interfaces/period.interface';
import { ReportsService } from '../reports/reports.service';
import type { ReportKind } from '../common/interfaces/report-kind.interface';
import { TooLarge } from '../clients/all-pages';
import { ExportRenderer } from './export-renderer.service';

/**
 * Produces exports in the background (research R-508). Work is found across
 * gyms in the untenanted `export_jobs` (identifiers and times only); each is
 * claimed, built and stored inside its own gym's scope. One runs per gym at a
 * time - the partial unique index on RUNNING is the guarantee - with up to four
 * gyms worked at once; an export's source
 * pages are fetched one after another, so exports never crowd out sales
 * (FR-012). A source failing fails the export with no file (FR-010). A claim
 * older than 10 minutes belonged to a worker that vanished and is taken again.
 */
const STALE = "interval '10 minutes'";
const GYMS_AT_ONCE = 4;

interface Job {
  export_id: string;
  tenant_id: string;
}

interface Claimed {
  report: ReportKind;
  format: 'XLSX' | 'PDF';
  parameters: {
    filters: { branchId?: string; status?: 'ACTIVE' | 'INACTIVE'; mainBranchId?: string };
    period: Period | null;
    withNames: boolean;
  };
  /** The claim's exact timestamp as PostgreSQL text: a JS Date would drop the microseconds and never match. */
  claim: string;
}

@Injectable()
export class ExportWorker {
  private timer?: NodeJS.Timeout;
  private running = false;
  private readonly log = new Logger('exports');

  constructor(
    private readonly reports: ReportsService,
    private readonly config: ConfigService<AppConfig, true>,
    private readonly metrics: Metrics,
    private readonly renderer: ExportRenderer,
    private readonly tx: TenantTransaction,
  ) {}

  start(intervalMs: number): void {
    this.timer = setInterval(() => void this.tick(), intervalMs);
    this.timer.unref?.();
  }

  stop(): void {
    clearInterval(this.timer);
  }

  /** One pass: at most one export per gym, up to four gyms at a time. Never throws. */
  async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const rows = await this.tx.system((em) =>
        em.query<Job[]>(
          `SELECT j.export_id, j.tenant_id FROM export_jobs j
            WHERE j.done_at IS NULL AND (j.started_at IS NULL OR j.started_at < now() - ${STALE})
              AND NOT EXISTS (SELECT 1 FROM export_jobs r
                               WHERE r.tenant_id = j.tenant_id AND r.export_id <> j.export_id
                                 AND r.done_at IS NULL AND r.started_at >= now() - ${STALE})
            ORDER BY j.requested_at LIMIT 50`,
        ),
      );
      // One job per gym, several gyms at once: a slow gym never holds up the others.
      const firstPerGym = [...new Map(rows.map((j) => [j.tenant_id, j] as const)).values()];
      for (let i = 0; i < firstPerGym.length; i += GYMS_AT_ONCE) {
        await Promise.all(firstPerGym.slice(i, i + GYMS_AT_ONCE).map((job) => this.run(job).catch((err) =>
          this.log.warn('export run failed', { tenantId: job.tenant_id, detail: errorCode(err) }))));
      }
    } catch (err) {
      this.log.warn('export pass failed', { detail: errorCode(err) });
    } finally {
      this.running = false;
    }
  }

  private async run(job: Job): Promise<void> {
    const claimed = await this.claim(job);
    if (!claimed) return;
    const { report: kind, format, parameters: p } = claimed;
    let outcome: { file: Buffer; name: string; rows: number } | { failure: 'too-large' | 'source-unavailable' };
    try {
      const report = await this.reports.build(
        kind,
        { tenantId: job.tenant_id, period: p.period, ...p.filters },
        { maxRows: this.config.get('EXPORT_MAX_ROWS', { infer: true }) },
        p.withNames,
      );
      const day = p.period?.from ?? new Date().toISOString().slice(0, 10);
      const filters = p.period ? `Del ${p.period.from} al ${p.period.to} (${p.period.timezone})` : 'Todos los clientes';
      const file = format === 'XLSX' ? await this.renderer.xlsx(kind, report) : await this.renderer.pdf(kind, report, filters, new Date());
      outcome = { file, name: this.renderer.fileName(kind, day, format), rows: report.rows.length };
    } catch (err) {
      outcome = { failure: err instanceof TooLarge ? 'too-large' : 'source-unavailable' };
      this.log.warn('export failed', { tenantId: job.tenant_id, detail: outcome.failure });
    }
    await this.tx.run(job.tenant_id, async (em) => {
      if ('file' in outcome) {
        await em.query(
          `UPDATE exports SET state = 'READY', file = $3, file_name = $4, row_count = $5, completed_at = now()
            WHERE id = $1 AND state = 'RUNNING' AND started_at = $2::timestamptz`,
          [job.export_id, claimed.claim, outcome.file, outcome.name, outcome.rows],
        );
      } else {
        await em.query(
          `UPDATE exports SET state = 'FAILED', failure = $3, completed_at = now() WHERE id = $1 AND state = 'RUNNING' AND started_at = $2::timestamptz`,
          [job.export_id, claimed.claim, outcome.failure],
        );
      }
      await em.query('UPDATE export_jobs SET done_at = now() WHERE export_id = $1', [job.export_id]);
    });
    this.metrics.exported(kind, format, 'file' in outcome ? 'ready' : 'failed');
  }

  /** PENDING, or RUNNING under a vanished worker, becomes ours; another export of the gym running means not now. */
  private async claim(job: Job): Promise<Claimed | null> {
    try {
      return await this.tx.run(job.tenant_id, async (em) => {
        // An UPDATE answers its returned rows and its count.
        const [rows] = await em.query<[Claimed[], number]>(
          `UPDATE exports SET state = 'RUNNING', started_at = now(), file = NULL
            WHERE id = $1 AND (state = 'PENDING' OR (state = 'RUNNING' AND started_at < now() - ${STALE}))
            RETURNING report, format, parameters, started_at::text AS claim`,
          [job.export_id],
        );
        if (!rows[0]) {
          // Finished or expired already: close its job so it is not looked at again.
          await em.query(
            `UPDATE export_jobs SET done_at = now() WHERE export_id = $1 AND done_at IS NULL
               AND EXISTS (SELECT 1 FROM exports WHERE id = $1 AND state IN ('READY', 'FAILED', 'EXPIRED'))`,
            [job.export_id],
          );
          return null;
        }
        await em.query('UPDATE export_jobs SET started_at = now() WHERE export_id = $1', [job.export_id]);
        return rows[0];
      });
    } catch (err) {
      if (pgCode(err) === '23505') return null; // another export of this gym is running
      throw err;
    }
  }
}
