import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { pgCode } from '../common/concurrency';
import type { AppConfig } from '../config/app-config';
import { TenantTransaction } from '../database/tenant-transaction.service';
import { Logger, errorCode } from '../observability/logging';
import { Metrics } from '../observability/metrics';
import { ReportsService } from '../reports/reports.service';
import type { ReportKind } from '../common/interfaces/report-kind.interface';
import { TooLarge } from '../clients/all-pages';
import { Export } from './entities/export.entity';
import { ExportJob } from './entities/export-job.entity';
import { ExportRenderer } from './export-renderer.service';
import type { ExportParameters } from './interfaces/export-parameters.interface';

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

interface Claimed {
  report: ReportKind;
  format: 'XLSX' | 'PDF';
  parameters: ExportParameters;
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
      // No row lock: the pick commits before any job is worked; the claim below is the guard.
      const rows = await this.tx.system((em) =>
        em
          .createQueryBuilder(ExportJob, 'j')
          .select(['j.exportId', 'j.tenantId'])
          .where('j.doneAt IS NULL')
          .andWhere(`(j.startedAt IS NULL OR j.startedAt < now() - ${STALE})`)
          .andWhere(
            `NOT EXISTS (SELECT 1 FROM export_jobs r
                          WHERE r.tenant_id = j.tenantId AND r.export_id <> j.exportId
                            AND r.done_at IS NULL AND r.started_at >= now() - ${STALE})`,
          )
          .orderBy('j.requestedAt')
          .limit(50)
          .getMany(),
      );
      // One job per gym, several gyms at once: a slow gym never holds up the others.
      const firstPerGym = [...new Map(rows.map((j) => [j.tenantId, j] as const)).values()];
      for (let i = 0; i < firstPerGym.length; i += GYMS_AT_ONCE) {
        await Promise.all(firstPerGym.slice(i, i + GYMS_AT_ONCE).map((job) => this.run(job).catch((err) =>
          this.log.warn('export run failed', { tenantId: job.tenantId, detail: errorCode(err) }))));
      }
    } catch (err) {
      this.log.warn('export pass failed', { detail: errorCode(err) });
    } finally {
      this.running = false;
    }
  }

  private async run(job: ExportJob): Promise<void> {
    const claimed = await this.claim(job);
    if (!claimed) return;
    const { report: kind, format, parameters: p } = claimed;
    let outcome: { file: Buffer; name: string; rows: number } | { failure: 'too-large' | 'source-unavailable' };
    try {
      const report = await this.reports.build(
        kind,
        { tenantId: job.tenantId, period: p.period, ...p.filters },
        { maxRows: this.config.get('EXPORT_MAX_ROWS', { infer: true }) },
        p.withNames,
      );
      const day = p.period?.from ?? new Date().toISOString().slice(0, 10);
      const filters = p.period ? `Del ${p.period.from} al ${p.period.to} (${p.period.timezone})` : 'Todos los clientes';
      const file = format === 'XLSX' ? await this.renderer.xlsx(kind, report) : await this.renderer.pdf(kind, report, filters, new Date());
      outcome = { file, name: this.renderer.fileName(kind, day, format), rows: report.rows.length };
    } catch (err) {
      outcome = { failure: err instanceof TooLarge ? 'too-large' : 'source-unavailable' };
      this.log.warn('export failed', { tenantId: job.tenantId, detail: outcome.failure });
    }
    await this.tx.run(job.tenantId, async (em) => {
      const finished =
        'file' in outcome
          ? { state: 'READY' as const, file: outcome.file, fileName: outcome.name, rowCount: outcome.rows }
          : { state: 'FAILED' as const, failure: outcome.failure };
      await em
        .createQueryBuilder()
        .update(Export)
        .set({ ...finished, completedAt: () => 'now()' })
        .where("id = :id AND state = 'RUNNING' AND started_at = CAST(:claim AS timestamptz)", { id: job.exportId, claim: claimed.claim })
        .execute();
      await em.update(ExportJob, { exportId: job.exportId }, { doneAt: () => 'now()' });
    });
    this.metrics.exported(kind, format, 'file' in outcome ? 'ready' : 'failed');
  }

  /** PENDING, or RUNNING under a vanished worker, becomes ours; another export of the gym running means not now. */
  private async claim(job: ExportJob): Promise<Claimed | null> {
    try {
      return await this.tx.run(job.tenantId, async (em) => {
        const { raw } = await em
          .createQueryBuilder()
          .update(Export)
          .set({ state: 'RUNNING', startedAt: () => 'now()', file: null })
          .where(`id = :id AND (state = 'PENDING' OR (state = 'RUNNING' AND started_at < now() - ${STALE}))`, { id: job.exportId })
          .returning('report, format, parameters, started_at::text AS claim')
          .execute();
        const claimed = (raw as Claimed[])[0];
        if (!claimed) {
          // Finished or expired already: close its job so it is not looked at again.
          await em
            .createQueryBuilder()
            .update(ExportJob)
            .set({ doneAt: () => 'now()' })
            .where('export_id = :id AND done_at IS NULL', { id: job.exportId })
            .andWhere("EXISTS (SELECT 1 FROM exports WHERE id = :id AND state IN ('READY', 'FAILED', 'EXPIRED'))")
            .execute();
          return null;
        }
        await em.update(ExportJob, { exportId: job.exportId }, { startedAt: () => 'now()' });
        return claimed;
      });
    } catch (err) {
      if (pgCode(err) === '23505') return null; // another export of this gym is running
      throw err;
    }
  }
}
