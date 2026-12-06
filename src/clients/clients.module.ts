import { HttpModule } from '@nestjs/axios';
import { Global, Module } from '@nestjs/common';
import { ObservabilityModule } from '../observability/observability.module';
import { AuditClient } from './audit.client';
import { BillingClient } from './billing.client';
import { OrganizationClient } from './organization.client';
import { PeopleClient } from './people.client';
import { ServiceTokenClient } from './service-token.client';
import { SourceReader } from './source-reader.service';

/** One client per source, and this service's own tokens - one each per process, for the core and the worker. */
@Global()
@Module({
  imports: [HttpModule, ObservabilityModule],
  providers: [ServiceTokenClient, SourceReader, PeopleClient, OrganizationClient, BillingClient, AuditClient],
  exports: [PeopleClient, OrganizationClient, BillingClient, AuditClient],
})
export class ClientsModule {}
