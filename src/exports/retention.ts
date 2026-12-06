import { Injectable, Module, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../config/app-config';
import { asSystem, withTenant } from '../database/db';
import { Logger, errorCode } from '../observability/logging';
import { ObservabilityModule } from '../observability/observability.module';
import { ReportsService } from '../reports/reports.service';
import { ExportWorker } from './worker';

/**
 * FR-011, research R-510: a file is kept for the retention after it is ready,
 * then removed - `file = NULL, state = EXPIRED` - and its record stays. The
 * application role has no DELETE.
 */
@Injectable()
export class RetentionSweeper {
  private timer?: NodeJS.Timeout;
  private readonly log = new Logger('retention');

  constructor(private readonly config: ConfigService<AppConfig, true>) {}

  start(intervalMs: number): void {
    this.timer = setInterval(() => void this.sweep(), intervalMs);
    this.timer.unref?.();
  }

  stop(): void {
    clearInterval(this.timer);
  }

  async sweep(): Promise<void> {
    try {
      const days = this.config.get('EXPORT_RETENTION_DAYS', { infer: true });
      const { rows } = await asSystem((tx) =>
        tx.query<{ export_id: string; tenant_id: string }>(
          `SELECT export_id, tenant_id FROM export_jobs
            WHERE done_at IS NOT NULL AND swept_at IS NULL AND done_at < now() - make_interval(days => $1) LIMIT 500`,
          [days],
        ),
      );
      for (const r of rows) {
        await withTenant(r.tenant_id, async (tx) => {
          await tx.query(`UPDATE exports SET state = 'EXPIRED', file = NULL WHERE id = $1 AND state = 'READY'`, [r.export_id]);
          await tx.query('UPDATE export_jobs SET swept_at = now() WHERE export_id = $1', [r.export_id]);
        });
      }
    } catch (err) {
      this.log.warn('retention pass failed', { detail: errorCode(err) });
    }
  }
}

/** The worker and the sweeper, once per process, in the core; stopped before the pool closes. */
@Module({ imports: [ObservabilityModule], providers: [ReportsService, ExportWorker, RetentionSweeper], exports: [ReportsService, ExportWorker] })
export class ExportsBackgroundModule implements OnApplicationBootstrap, OnModuleDestroy {
  constructor(
    private readonly worker: ExportWorker,
    private readonly sweeper: RetentionSweeper,
    private readonly config: ConfigService<AppConfig, true>,
  ) {}

  onApplicationBootstrap(): void {
    this.worker.start(this.config.get('EXPORT_POLL_MS', { infer: true }));
    this.sweeper.start(this.config.get('RETENTION_SWEEP_MS', { infer: true }));
  }

  onModuleDestroy(): void {
    this.worker.stop();
    this.sweeper.stop();
  }
}
