import { Global, Module } from '@nestjs/common';
import { ObservabilityModule } from '../observability/observability.module';
import { Keys } from '../security/keys';
import { ServiceTokenClient } from './service-token.client';
import { Sources } from './sources';

/** Auth's key set, this service's own tokens and the sources - one each per process, for the core and the worker. */
@Global()
@Module({ imports: [ObservabilityModule], providers: [Keys, ServiceTokenClient, Sources], exports: [Keys, ServiceTokenClient, Sources] })
export class SourcesModule {}
