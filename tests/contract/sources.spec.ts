import { decodeJwt } from 'jose';
import { Gym } from '../support/gym';
import { RunningService } from '../support/service';
import type { Seen, Source } from '../support/sources';
import { waitFor } from '../support/wait';

/**
 * contracts/sources.md: every request this service sends - on the dashboard, every report and an export -
 * is one of the contracts listed there, with that contract's credential and the gym in X-Virtue-Tenant-Id.
 * A service token carries audience = the owner, subject reporting, and only scopes of C21's rows for it;
 * C6 alone carries the staff session forwarded.
 */
const CONTRACTS: Record<string, string> = {
  'people POST /internal/v1/people/summaries': 'people:person-summaries', // C3
  'people GET /internal/v1/clients': 'people:clients-list', // C22
  'people GET /internal/v1/clients/counts': 'people:clients-list', // C22
  'organization GET /internal/v1/configuration': 'session', // C6
  'organization GET /internal/v1/branches': 'organization:branches-list', // C23
  'billing GET /internal/v1/memberships/expiring': 'billing:expiring-memberships', // C15
  'billing GET /internal/v1/payments': 'billing:payments', // C16
  'billing GET /internal/v1/revenue/summary': 'billing:payments', // C16
  'billing GET /internal/v1/enrollments': 'billing:enrollments', // C24
  'billing GET /internal/v1/memberships/movements': 'billing:movements', // C25
  'billing POST /internal/v1/clients/active-memberships': 'billing:client-memberships', // C26
  'audit GET /internal/v1/activity': 'audit:activity-read', // C17
};

/** C21's rows for `reporting`. */
const GRANTED: Record<Source, string[]> = {
  people: ['people:person-summaries', 'people:clients-list'],
  organization: ['organization:branches-list'],
  billing: ['billing:client-memberships', 'billing:expiring-memberships', 'billing:payments', 'billing:enrollments', 'billing:movements'],
  audit: ['audit:activity-read'],
};

describe('outbound calls (contracts/sources.md)', () => {
  let service: RunningService;
  let gym: Gym;
  let seen: Seen[];
  beforeAll(async () => {
    service = await RunningService.start();
    gym = await Gym.open(service);
    service.sources.seen.length = 0;
    expect((await gym.call('GET', '/api/v1/dashboard')).status).toBe(200);
    for (const r of ['payments', 'memberships', 'clients', 'branches']) expect((await gym.call('GET', `/api/v1/reports/${r}`)).status).toBe(200);
    for (const report of ['PAYMENTS', 'MEMBERSHIPS', 'CLIENTS', 'BRANCHES']) {
      const req = await gym.call('POST', '/api/v1/exports', { report, format: 'XLSX' });
      await waitFor(async () => ((await gym.call('GET', `/api/v1/exports/${req.body.exportId}`)).body.state === 'READY' ? true : undefined));
    }
    seen = [...service.sources.seen];
  });
  afterAll(() => service.stop());

  const key = (s: Seen) => `${s.source} ${s.method} ${new URL(s.path, 'http://x').pathname}`;

  it('calls only the contracts listed, and every one of them', () => {
    expect(seen.map(key).filter((k) => !(k in CONTRACTS))).toEqual([]);
    expect(new Set(seen.map(key))).toEqual(new Set(Object.keys(CONTRACTS)));
  });

  it('a service token for the owner, from reporting, with only its C21 scopes and the contract\'s; the gym named', () => {
    for (const s of seen.filter((x) => CONTRACTS[key(x)] !== 'session')) {
      const claims = decodeJwt(s.authorization!.replace(/^Bearer /, ''));
      expect({ call: key(s), aud: claims.aud, sub: claims.sub, use: claims.token_use, tenant: s.tenant })
        .toEqual({ call: key(s), aud: s.source, sub: 'reporting', use: 'service', tenant: gym.tenantId });
      const scopes = String(claims.scope).split(' ');
      expect(scopes).toContain(CONTRACTS[key(s)]);
      for (const scope of scopes) expect(GRANTED[s.source]).toContain(scope);
    }
  });

  it('C6 carries the staff session itself, and no service token', () => {
    const c6 = seen.filter((s) => CONTRACTS[key(s)] === 'session');
    expect(c6.length).toBeGreaterThan(0);
    for (const s of c6) expect(s.authorization).toBe(`Bearer ${gym.token}`);
  });
});
