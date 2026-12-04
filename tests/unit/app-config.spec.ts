import { loadConfig } from '../../src/config/app-config';

const VALID = {
  DATABASE_URL: 'postgres://reporting_app:secret-pw@localhost:5439/reporting',
  MIGRATION_DATABASE_URL: 'postgres://reporting_owner:owner-pw@localhost:5439/reporting',
  AUTH_JWKS_URL: 'http://localhost:8083/internal/v1/.well-known/jwks.json',
  AUTH_TOKEN_URL: 'http://localhost:8083/internal/v1/oauth/token',
  REPORTING_SERVICE_KEY_FILE: 'keys/reporting.pem',
  REPORTING_SERVICE_KEY_ID: 'k1',
  PEOPLE_BASE_URL: 'http://localhost:8082',
  ORGANIZATION_BASE_URL: 'http://localhost:8081',
  BILLING_BASE_URL: 'http://localhost:8087',
  AUDIT_BASE_URL: 'http://localhost:8085',
};

describe('configuration', () => {
  it('accepts a complete environment and applies the defaults', () => {
    const c = loadConfig(VALID);
    expect([c.APP_PORT, c.MANAGEMENT_PORT, c.CARD_TIMEOUT_MS, c.REPORT_TIMEOUT_MS, c.EXPORT_RETENTION_DAYS]).toEqual([8088, 8188, 2500, 10000, 7]);
  });

  it('names a missing or malformed variable and never echoes a value', () => {
    const { AUDIT_BASE_URL: _a, ...rest } = VALID;
    let message = '';
    try {
      loadConfig({ ...rest, MIGRATION_DATABASE_URL: 'not a url owner-pw' });
    } catch (err) {
      message = (err as Error).message;
    }
    expect(message).toContain('AUDIT_BASE_URL');
    expect(message).toContain('MIGRATION_DATABASE_URL');
    expect(message).not.toContain('owner-pw');
  });
});
