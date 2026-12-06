import { Module, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../config/app-config';
import { DatabaseModule } from '../database/database.module';
import { ObservabilityModule } from '../observability/observability.module';
import { ReportsService } from '../reports/reports.service';
import { ExportRenderer } from './export-renderer.service';
import { RetentionSweeper } from './export-retention.sweeper';
import { ExportWorker } from './export.worker';

/** The worker and the sweeper, once per process, in the core; stopped before the pool closes. */
@Module({ imports: [ObservabilityModule, DatabaseModule], providers: [ReportsService, ExportWorker, ExportRenderer, RetentionSweeper], exports: [ReportsService, ExportWorker] })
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
