import { Injectable } from '@nestjs/common';
import { HealthIndicatorService } from '@nestjs/terminus';
import { TenantTransaction } from '../database/tenant-transaction.service';

/**
 * Ready when this service's own database answers and no export has been running
 * for more than 10 minutes (research R-508): a stuck worker shows here. The
 * sources are not part of readiness - with them down, figures are shown
 * unavailable (FR-018). A failure carries no detail.
 */
const OVERDUE = "interval '10 minutes'";

@Injectable()
export class DatabaseHealthIndicator {
  constructor(
    private readonly indicator: HealthIndicatorService,
    private readonly tx: TenantTransaction,
  ) {}

  async isHealthy(key: string) {
    const check = this.indicator.check(key);
    try {
      // raw SQL: readiness is one EXISTS.
      const rows = await this.tx.system((em) =>
        em.query<{ overdue: boolean }[]>(
          `SELECT EXISTS (SELECT 1 FROM export_jobs
                           WHERE done_at IS NULL AND started_at < now() - ${OVERDUE}) AS overdue`,
        ),
      );
      return rows[0].overdue ? check.down() : check.up();
    } catch {
      return check.down();
    }
  }
}
