import { type DynamicModule, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { loadConfig } from './config/app-config';
import { DatabaseModule } from './database/database.module';
import { ObservabilityModule } from './observability/observability.module';
import { ExportsBackgroundModule } from './exports/exports-background.module';
import { ClientsModule } from './clients/clients.module';
import { Keys } from './security/keys.service';

/**
 * Everything the two listeners share, built once (as 004-008): the
 * configuration, the pool, Auth's key set, this service's own service-token
 * client, the sources, the report builder, the export worker and retention
 * sweeper, and the metrics registry. No broker.
 */
@Module({})
export class CoreModule {
  static forRoot(env: NodeJS.ProcessEnv = process.env, extra: DynamicModule['imports'] = []): DynamicModule {
    return {
      module: CoreModule,
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, skipProcessEnv: true, load: [() => ({ ...loadConfig(env) })] }),
        ObservabilityModule,
        DatabaseModule,
        ClientsModule,
        ExportsBackgroundModule,
        ...extra,
      ],
      providers: [Keys],
      exports: [Keys],
    };
  }
}
