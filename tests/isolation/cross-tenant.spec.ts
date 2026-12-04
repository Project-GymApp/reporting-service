import { randomUUID } from 'node:crypto';
import { Gym } from '../support/gym';
import { RunningService } from '../support/service';

/** US4, FR-014, FR-017, SC-003: two gyms' reports never meet. */
describe('cross-tenant (US4)', () => {
  let service: RunningService;
  let a: Gym;
  let b: Gym;
  beforeAll(async () => {
    service = await RunningService.start();
    a = await Gym.open(service);
    b = await Gym.open(service);
  });
  afterAll(() => service.stop());

  it('every call made for gym A names gym A and nothing else; nothing of gym B appears', async () => {
    service.sources.seen.length = 0;
    const answers = [
      await a.call('GET', '/api/v1/dashboard'),
      ...(await Promise.all(['payments', 'memberships', 'clients', 'branches'].map((r) => a.call('GET', `/api/v1/reports/${r}`)))),
    ];
    for (const r of answers) expect(r.status).toBe(200);
    const named = service.sources.seen.filter((s) => s.tenant !== undefined).map((s) => s.tenant);
    expect(new Set(named)).toEqual(new Set([a.tenantId]));
    const text = JSON.stringify(answers.map((r) => r.body));
    for (const id of [...Object.values(b.ids), b.norte, b.sur, b.tenantId]) expect(text).not.toContain(id);
    expect(answers[0].body.cards.revenue.totals).toEqual([{ currency: 'COP', total: 490000 }]);
  });

  it('a gym is taken from the session only: a gym header from the caller is ignored', async () => {
    service.sources.seen.length = 0;
    await service.call('GET', '/api/v1/dashboard', a.token, undefined, { 'X-Virtue-Tenant-Id': b.tenantId });
    expect(new Set(service.sources.seen.filter((s) => s.tenant).map((s) => s.tenant))).toEqual(new Set([a.tenantId]));
  });

  it('gym B\'s export and file are unknown to gym A', async () => {
    const exp = await b.call('POST', '/api/v1/exports', { report: 'PAYMENTS', format: 'XLSX' });
    expect(exp.status).toBe(202);
    const id = exp.body.exportId as string;
    for (const path of [`/api/v1/exports/${id}`, `/api/v1/exports/${id}/file`]) {
      const theirs = await a.call('GET', path);
      const unknown = await a.call('GET', path.replace(id, randomUUID()));
      expect([theirs.status, unknown.status]).toEqual([404, 404]);
    }
    expect(JSON.stringify((await a.call('GET', '/api/v1/exports')).body)).not.toContain(id);
  });
});
