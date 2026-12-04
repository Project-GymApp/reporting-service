import { Gym } from '../support/gym';
import { RunningService } from '../support/service';

/** US1, FR-001-FR-003: the owner sees the state of the gym at a glance. */
describe('dashboard', () => {
  let service: RunningService;
  beforeAll(async () => (service = await RunningService.start()));
  afterAll(() => service.stop());

  it('shows the five cards, each equal to its source\'s figure for the current month', async () => {
    const gym = await Gym.open(service);
    const res = await gym.call('GET', '/api/v1/dashboard');
    expect(res.status).toBe(200);
    expect(res.body.period).toMatchObject({ timezone: 'America/Bogota' });
    const c = res.body.cards;
    expect(c.activeClients).toEqual({ available: true, value: 3, scope: 'gym' });
    expect(c.endingSoon.available).toBe(true);
    expect(c.endingSoon.items.map((i: { clientName: string }) => i.clientName)).toEqual(['Ana Ruiz', 'Caro Paz']);
    expect(c.revenue).toEqual({ available: true, totals: [{ currency: 'COP', total: 490000 }], scope: 'gym' });
    expect(c.newEnrollments).toEqual({ available: true, value: 2, scope: 'gym' });
    expect(c.recentActivity.available).toBe(true);
    expect(c.recentActivity.items.map((i: { description: string }) => i.description)).toEqual(['Pago registrado (1)', 'Pago registrado (2)', 'Pago registrado (3)']);
    expect(c.recentActivity.items[0].staffName).toBe('Laura Recepción');
  });

  it('restricted to a branch: attributable cards narrow, activity says it is gym-wide', async () => {
    const gym = await Gym.open(service);
    const c = (await gym.call('GET', `/api/v1/dashboard?branchId=${gym.norte}`)).body.cards;
    expect(c.activeClients).toEqual({ available: true, value: 2, scope: 'branch' });
    expect(c.revenue).toEqual({ available: true, totals: [{ currency: 'COP', total: 290000 }], scope: 'branch' });
    expect(c.newEnrollments).toEqual({ available: true, value: 1, scope: 'branch' });
    expect(c.endingSoon.items.map((i: { clientName: string }) => i.clientName)).toEqual(['Ana Ruiz']);
    expect(c.recentActivity.scope).toBe('gym');
  });

  it('a past period counts only that period, in the gym\'s timezone', async () => {
    const gym = await Gym.open(service);
    const res = await gym.call('GET', '/api/v1/dashboard?from=2025-01-01&to=2025-01-31');
    expect(res.body.period).toMatchObject({ from: '2025-01-01', to: '2025-01-31' });
    expect(res.body.cards.revenue).toEqual({ available: true, totals: [], scope: 'gym' });
    expect(res.body.cards.newEnrollments.value).toBe(0);
    const bad = await gym.call('GET', '/api/v1/dashboard?from=2025-02-01&to=2025-01-01');
    expect(bad.status).toBe(400);
  });

  it('needs a staff session', async () => {
    expect((await service.call('GET', '/api/v1/dashboard')).status).toBe(401);
    expect((await service.call('GET', '/api/v1/dashboard', await service.issuer.service({ aud: 'reporting' }))).status).toBe(401);
  });
});
