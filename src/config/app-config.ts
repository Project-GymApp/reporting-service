import { applyDecorators } from '@nestjs/common';
import { Type, plainToInstance } from 'class-transformer';
import { IsInt, IsString, Max, Min, MinLength, ValidateBy, validateSync } from 'class-validator';

const IsUrl = () =>
  ValidateBy({ name: 'isUrl', validator: { validate: (v) => typeof v === 'string' && URL.canParse(v) } });

const PositiveInt = () => applyDecorators(Type(() => Number), IsInt(), Min(1));
const Port = () => applyDecorators(PositiveInt(), Max(65535));

export class AppConfig {
  @IsUrl() DATABASE_URL!: string;
  @IsUrl() MIGRATION_DATABASE_URL!: string;

  @IsUrl() AUTH_JWKS_URL!: string;
  @IsUrl() AUTH_TOKEN_URL!: string;
  @IsString() @MinLength(1) REPORTING_SERVICE_KEY_FILE!: string;
  @IsString() @MinLength(1) REPORTING_SERVICE_KEY_ID!: string;

  @IsUrl() PEOPLE_BASE_URL!: string;
  @IsUrl() ORGANIZATION_BASE_URL!: string;
  @IsUrl() BILLING_BASE_URL!: string;
  @IsUrl() AUDIT_BASE_URL!: string;
  @PositiveInt() CARD_TIMEOUT_MS = 2500;
  @PositiveInt() REPORT_TIMEOUT_MS = 10_000;

  @PositiveInt() EXPORT_POLL_MS = 2000;
  @PositiveInt() EXPORT_MAX_ROWS = 50_000;
  @PositiveInt() EXPORT_RETENTION_DAYS = 7;
  @PositiveInt() RETENTION_SWEEP_MS = 3_600_000;

  @Port() APP_PORT = 8088;
  @Port() MANAGEMENT_PORT = 8188;
}

const KEYS = new Set(Object.keys(new AppConfig()));

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const declared = Object.fromEntries(Object.entries(env).filter(([k]) => KEYS.has(k)));
  const config = plainToInstance(AppConfig, declared, { exposeDefaultValues: true });
  const issues = validateSync(config).map((e) => `${e.property}: ${Object.keys(e.constraints ?? {}).join(', ')}`);
  if (config.APP_PORT === config.MANAGEMENT_PORT) issues.push('MANAGEMENT_PORT: ports must differ');
  if (issues.length) throw new Error(`Invalid configuration - ${issues.join('; ')}`);
  return config;
}
