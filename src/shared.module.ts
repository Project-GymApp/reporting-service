import { type DynamicModule, type INestApplicationContext, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TenantTransaction } from './database/tenant-transaction.service';
import { Metrics } from './observability/metrics';
import { ReportsService } from './reports/reports.service';
import { Keys } from './security/keys.service';
import { AuditClient } from './clients/audit.client';
import { BillingClient } from './clients/billing.client';
import { OrganizationClient } from './clients/organization.client';
import { PeopleClient } from './clients/people.client';

/** What feature modules may inject from the core. */
const SHARED = [ConfigService, Metrics, TenantTransaction, Keys, PeopleClient, OrganizationClient, BillingClient, AuditClient, ReportsService];

@Module({})
export class SharedModule {
  static from(core: INestApplicationContext): DynamicModule {
    return {
      module: SharedModule,
      global: true,
      providers: SHARED.map((token) => ({ provide: token, useValue: core.get(token, { strict: false }) })),
      exports: SHARED,
    };
  }
}
