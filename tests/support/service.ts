import type { INestApplicationContext } from '@nestjs/common';
import { createCore, serve, shutdown } from '../../src/app';
import { type Listeners } from '../../src/common/interfaces/listeners.interface';
import { appUrl, ownerUrl } from './db';
import { FakeSources } from './sources';
import { TestIssuer } from './tokens';

/** One running instance with its own Auth stand-in and stand-ins for every source. */
export class RunningService {
  private constructor(
    readonly core: INestApplicationContext,
    readonly listeners: Listeners,
    readonly issuer: TestIssuer,
    readonly sources: FakeSources,
    readonly base: string,
  ) {}

  static async start(overrides: Record<string, string> = {}): Promise<RunningService> {
    const issuer = await TestIssuer.start();
    const sources = await FakeSources.start();
    const core = await createCore({
      DATABASE_URL: appUrl(),
      MIGRATION_DATABASE_URL: ownerUrl(),
      AUTH_JWKS_URL: issuer.jwksUrl,
      AUTH_TOKEN_URL: issuer.tokenUrl,
      REPORTING_SERVICE_KEY_FILE: issuer.keyFile,
      REPORTING_SERVICE_KEY_ID: 'test-client-1',
      PEOPLE_BASE_URL: sources.url('people'),
      ORGANIZATION_BASE_URL: sources.url('organization'),
      BILLING_BASE_URL: sources.url('billing'),
      AUDIT_BASE_URL: sources.url('audit'),
      CARD_TIMEOUT_MS: '1000',
      REPORT_TIMEOUT_MS: '2000',
      EXPORT_POLL_MS: '200',
      ...overrides,
    });
    const listeners = await serve(core, { application: 0, management: 0 });
    const base = (await listeners.application.getUrl()).replace('[::1]', '127.0.0.1');
    return new RunningService(core, listeners, issuer, sources, base);
  }

  async managementUrl(): Promise<string> {
    return (await this.listeners.management.getUrl()).replace('[::1]', '127.0.0.1');
  }

  async call(method: string, path: string, token?: string, body?: unknown, headers: Record<string, string> = {}) {
    const res = await fetch(`${this.base}${path}`, {
      method,
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const type = res.headers.get('content-type') ?? '';
    const buf = Buffer.from(await res.arrayBuffer());
    const text = type.includes('json') ? buf.toString('utf8') : '';
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { status: res.status, body: (text ? JSON.parse(text) : undefined) as any, raw: buf, type, disposition: res.headers.get('content-disposition') };
  }

  async stop(): Promise<void> {
    await shutdown(this.core, this.listeners);
    await this.sources.stop();
    await this.issuer.stop();
  }
}
