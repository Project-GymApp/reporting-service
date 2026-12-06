import { type DynamicModule, type INestApplicationContext, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { loadConfig } from './config/app-config';
import { DatabaseModule } from './database/database.module';
import { Metrics } from './observability/metrics';
import { ObservabilityModule } from './observability/observability.module';
import { ExportsBackgroundModule } from './exports/exports-background.module';
import { ReportsService } from './reports/reports.service';
import { Keys } from './security/keys';
import { Sources } from './sources/sources';
import { SourcesModule } from './sources/sources.module';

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
        SourcesModule,
        ExportsBackgroundModule,
        ...extra,
      ],
    };
  }
}

/** What feature modules may inject from the core. */
const SHARED = [ConfigService, Metrics, Keys, Sources, ReportsService];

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
