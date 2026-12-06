import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../config/app-config';
import { TenantTransaction } from '../database/tenant-transaction.service';
import { Logger, errorCode } from '../observability/logging';
import { Export } from './entities/export.entity';
import { ExportJob } from './entities/export-job.entity';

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
        em
          .createQueryBuilder(ExportJob, 'j')
          .select(['j.exportId', 'j.tenantId'])
          .where('j.doneAt IS NOT NULL AND j.sweptAt IS NULL')
          .andWhere('j.doneAt < now() - make_interval(days => :days)', { days })
          .limit(500)
          .getMany(),
      );
      for (const r of rows) {
        await this.tx.run(r.tenantId, async (em) => {
          await em.update(Export, { id: r.exportId, state: 'READY' }, { state: 'EXPIRED', file: null });
          await em.update(ExportJob, { exportId: r.exportId }, { sweptAt: () => 'now()' });
        });
      }
    } catch (err) {
      this.log.warn('retention pass failed', { detail: errorCode(err) });
    }
  }
}
