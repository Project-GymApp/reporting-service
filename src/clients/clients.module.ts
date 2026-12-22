import { HttpModule } from '@nestjs/axios';
import { Global, Module } from '@nestjs/common';
import { ObservabilityModule } from '../observability/observability.module';
import { AuditClient } from './audit.client';
import { BillingClient } from './billing.client';
import { OrganizationClient } from './organization.client';
import { PeopleClient } from './people.client';
import { ServiceTokenClient } from './service-token.client';
import { SourceReader } from './source-reader.service';

@Global()
@Module({
  imports: [HttpModule, ObservabilityModule],
  providers: [ServiceTokenClient, SourceReader, PeopleClient, OrganizationClient, BillingClient, AuditClient],
  exports: [PeopleClient, OrganizationClient, BillingClient, AuditClient],
})
export class ClientsModule {}
