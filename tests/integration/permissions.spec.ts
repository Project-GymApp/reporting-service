import { FIGURES } from '../../src/security/permissions';
import { Gym } from '../support/gym';
import { RunningService } from '../support/service';
import { ALL_PERMS } from '../support/tokens';

/** US5, FR-016, Clarification Q1, research R-505: staff see only what they may see. */
describe('permissions per figure', () => {
  let service: RunningService;
  beforeAll(async () => (service = await RunningService.start()));
  afterAll(() => service.stop());

  const CARDS = ['activeClients', 'endingSoon', 'revenue', 'newEnrollments', 'recentActivity'] as const;
  const REPORTS = { paymentsReport: 'payments', membershipsReport: 'memberships', clientsReport: 'clients', branchesReport: 'branches' } as const;
  const EXPORTS = { paymentsReport: 'PAYMENTS', membershipsReport: 'MEMBERSHIPS', clientsReport: 'CLIENTS', branchesReport: 'BRANCHES' } as const;

  it.each(ALL_PERMS)('without %s, exactly the cards that need it disappear', async (missing) => {
    const gym = await Gym.open(service, ALL_PERMS.filter((p) => p !== missing));
    const cards = Object.keys((await gym.call('GET', '/api/v1/dashboard')).body.cards).sort();
    const expected = CARDS.filter((c) => !(FIGURES[c] as readonly string[]).includes(missing)).sort();
    expect(cards).toEqual(expected);
  });

  it.each(ALL_PERMS)('without %s, exactly the reports and exports that need it are refused', async (missing) => {
    const gym = await Gym.open(service, ALL_PERMS.filter((p) => p !== missing));
    for (const [figure, path] of Object.entries(REPORTS)) {
      const needs = (FIGURES[figure as keyof typeof REPORTS] as readonly string[]).includes(missing);
      expect([path, (await gym.call('GET', `/api/v1/reports/${path}`)).status]).toEqual([path, needs ? 403 : 200]);
      const exp = await gym.call('POST', '/api/v1/exports', { report: EXPORTS[figure as keyof typeof EXPORTS], format: 'PDF' });
      expect([path, exp.status]).toEqual([path, needs ? 403 : 202]);
    }
  });

  it('a receptionist without payments.read sees no money anywhere', async () => {
    const gym = await Gym.open(service, ['clients.read', 'memberships.read', 'branches.read', 'activity.read']);
    const dash = await gym.call('GET', '/api/v1/dashboard');
    expect(dash.body.cards.revenue).toBeUndefined();
    expect((await gym.call('GET', '/api/v1/reports/payments')).status).toBe(403);
    expect((await gym.call('GET', '/api/v1/reports/branches')).status).toBe(403);
    expect(JSON.stringify(dash.body)).not.toMatch(/490000|170000/);
  });

  it('the memberships report without clients.read shows no names', async () => {
    const gym = await Gym.open(service, ['memberships.read']);
    const r = (await gym.call('GET', '/api/v1/reports/memberships')).body;
    expect(r.namesAvailable).toBe(false);
    expect(r.endingSoon.every((e: { clientName: unknown }) => e.clientName === null)).toBe(true);
  });

  it('the owner, with every permission, sees everything', async () => {
    const gym = await Gym.open(service);
    expect(Object.keys((await gym.call('GET', '/api/v1/dashboard')).body.cards).sort()).toEqual([...CARDS].sort());
  });
});
