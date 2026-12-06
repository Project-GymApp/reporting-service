import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../config/app-config';
import { TenantTransaction } from '../database/tenant-transaction.service';
import { Logger, errorCode } from '../observability/logging';

/**
 * FR-011, research R-510: a file is kept for the retention after it is ready,
 * then removed - `file = NULL, state = EXPIRED` - and its record stays. The
 * application role has no DELETE.
 */
@Injectable()
export class RetentionSweeper {
  private timer?: NodeJS.Timeout;
  private readonly log = new Logger('retention');

  constructor(
    private readonly config: ConfigService<AppConfig, true>,
    private readonly tx: TenantTransaction,
  ) {}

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
      const rows = await this.tx.system((em) =>
        em.query<{ export_id: string; tenant_id: string }[]>(
          `SELECT export_id, tenant_id FROM export_jobs
            WHERE done_at IS NOT NULL AND swept_at IS NULL AND done_at < now() - make_interval(days => $1) LIMIT 500`,
          [days],
        ),
      );
      for (const r of rows) {
        await this.tx.run(r.tenant_id, async (em) => {
          await em.query(`UPDATE exports SET state = 'EXPIRED', file = NULL WHERE id = $1 AND state = 'READY'`, [r.export_id]);
          await em.query('UPDATE export_jobs SET swept_at = now() WHERE export_id = $1', [r.export_id]);
        });
      }
    } catch (err) {
      this.log.warn('retention pass failed', { detail: errorCode(err) });
    }
  }
}
