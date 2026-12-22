import { Gym } from '../support/gym';
import { RunningService } from '../support/service';

describe('reports', () => {
  let service: RunningService;
  beforeAll(async () => (service = await RunningService.start()));
  afterAll(() => service.stop());

  describe('payments', () => {
    it('lists every payment with names, branch of sale and staff; totals by method and in all', async () => {
      const gym = await Gym.open(service);
      const r = (await gym.call('GET', '/api/v1/reports/payments')).body;
      expect(r.namesAvailable).toBe(true);
      expect(r.rows.map((x: { clientName: string; amount: number; paymentMethodName: string; branchName: string; staffName: string }) =>
        [x.clientName, x.amount, x.paymentMethodName, x.branchName, x.staffName])).toEqual([
        ['Ana Ruiz', 170000, 'Efectivo', 'Sede Norte', 'Laura Recepción'],
        ['Beto Gil', 120000, 'Nequi', 'Sede Norte', 'Laura Recepción'],
        ['Caro Paz', 200000, 'Efectivo', 'Sede Sur', 'Laura Recepción'],
      ]);
      expect(r.rows[0]).toMatchObject({ receiptNumber: 1, currency: 'COP' });
      expect(r.totals).toEqual({
        all: [{ currency: 'COP', total: 490000 }],
        byMethod: [{ key: 'Efectivo', currency: 'COP', total: 370000 }, { key: 'Nequi', currency: 'COP', total: 120000 }],
      });
    });

    it('a payment made online has nobody who received it (017)', async () => {
      const gym = await Gym.open(service);
      const [paid] = service.sources.payments.filter((p) => p.tenantId === gym.tenantId);
      Object.assign(paid, { paymentMethodName: 'Pago en línea', receivedByStaffId: null });
      const r = (await gym.call('GET', '/api/v1/reports/payments')).body;
      expect(r.namesAvailable).toBe(true);
      expect(r.rows.find((x: { paymentMethodName: string }) => x.paymentMethodName === 'Pago en línea')).toMatchObject({ receivedByStaffId: null, staffName: null, clientName: expect.any(String) });
      expect(r.rows.filter((x: { staffName: string | null }) => x.staffName === 'Laura Recepción')).toHaveLength(2);
    });

    it('filters by branch of sale and pages', async () => {
      const gym = await Gym.open(service);
      const sur = (await gym.call('GET', `/api/v1/reports/payments?branchId=${gym.sur}`)).body;
      expect(sur.rows.map((x: { clientName: string }) => x.clientName)).toEqual(['Caro Paz']);
      expect(sur.totals.all).toEqual([{ currency: 'COP', total: 200000 }]);
      const p1 = (await gym.call('GET', '/api/v1/reports/payments?limit=2')).body;
      expect(p1.rows).toHaveLength(2);
      const p2 = (await gym.call('GET', `/api/v1/reports/payments?limit=2&cursor=${p1.nextCursor}`)).body;
      expect([p2.rows.map((x: { clientName: string }) => x.clientName), p2.nextCursor]).toEqual([['Caro Paz'], null]);
    });

    it('two currencies are never added together', async () => {
      const gym = await Gym.open(service);
      service.sources.payments.push({ ...service.sources.payments.find((p) => p.tenantId === gym.tenantId)!, paymentId: 'x', currency: 'USD', amount: 50 });
      const r = (await gym.call('GET', '/api/v1/reports/payments')).body;
      expect(r.totals.all).toEqual([{ currency: 'COP', total: 490000 }, { currency: 'USD', total: 50 }]);
    });

    it('with People down, shows identifiers in place of names and says so; with Billing down, 503', async () => {
      const gym = await Gym.open(service);
      service.sources.down.add('people');
      try {
        const r = (await gym.call('GET', '/api/v1/reports/payments')).body;
        expect(r.namesAvailable).toBe(false);
        expect(r.rows[0]).toMatchObject({ clientName: null, clientId: gym.ids.ana, amount: 170000 });
      } finally {
        service.sources.down.clear();
      }
      service.sources.down.add('billing');
      try {
        expect((await gym.call('GET', '/api/v1/reports/payments')).status).toBe(503);
      } finally {
        service.sources.down.clear();
      }
    });
  });

  it('memberships: by plan, and those ending soon with names', async () => {
    const gym = await Gym.open(service);
    const r = (await gym.call('GET', '/api/v1/reports/memberships')).body;
    expect(r.byPlan).toEqual([
      { planName: 'Mensual Full', enrollments: 1, renewals: 2, ended: 0, expired: 1 },
      { planName: 'Trimestral', enrollments: 1, renewals: 0, ended: 0, expired: 0 },
    ]);
    expect(r.endingSoon.map((x: { clientName: string }) => x.clientName)).toEqual(['Ana Ruiz', 'Caro Paz']);
  });

  describe('clients', () => {
    it('lists Q2\'s fields only, with the active membership', async () => {
      const gym = await Gym.open(service);
      service.sources.leakContactFields = true;
      try {
        const r = (await gym.call('GET', '/api/v1/reports/clients')).body;
        expect(r.rows.map((x: { name: string }) => x.name)).toEqual(['Ana Ruiz', 'Beto Gil', 'Caro Paz', 'Dani Sol']);
        for (const row of r.rows) {
          expect(Object.keys(row).sort()).toEqual(['activeMembership', 'clientId', 'mainBranchId', 'mainBranchName', 'name', 'registrationDate', 'status']);
        }
        expect(JSON.stringify(r)).not.toMatch(/leak@example|3001234567/);
        expect(r.rows[0].activeMembership).toMatchObject({ planName: 'Mensual Full' });
        expect(r.rows[3]).toMatchObject({ status: 'INACTIVE', activeMembership: null });
      } finally {
        service.sources.leakContactFields = false;
      }
    });

    it('filters by status and main branch', async () => {
      const gym = await Gym.open(service);
      const r = (await gym.call('GET', `/api/v1/reports/clients?status=ACTIVE&mainBranchId=${gym.sur}`)).body;
      expect(r.rows.map((x: { name: string }) => x.name)).toEqual(['Caro Paz']);
    });
  });

  it('branches: active clients, enrollments and revenue by branch of sale, adding up to the payments total', async () => {
    const gym = await Gym.open(service);
    const r = (await gym.call('GET', '/api/v1/reports/branches')).body;
    expect(r.rows).toEqual([
      { branchId: gym.norte, name: 'Sede Norte', status: 'ACTIVE', activeClients: 2, newEnrollments: 1, revenue: [{ currency: 'COP', total: 290000 }] },
      { branchId: gym.sur, name: 'Sede Sur', status: 'ACTIVE', activeClients: 1, newEnrollments: 1, revenue: [{ currency: 'COP', total: 200000 }] },
    ]);
    service.sources.clients.get(gym.ids.ana)!.mainBranchId = gym.sur;
    const after = (await gym.call('GET', '/api/v1/reports/branches')).body;
    expect(after.rows.map((x: { revenue: unknown }) => x.revenue)).toEqual(r.rows.map((x: { revenue: unknown }) => x.revenue));
  });

  it('every call names the gym and only it', async () => {
    const gym = await Gym.open(service);
    service.sources.seen.length = 0;
    for (const report of ['payments', 'memberships', 'clients', 'branches']) await gym.call('GET', `/api/v1/reports/${report}`);
    const tenants = new Set(service.sources.seen.filter((s) => s.tenant !== undefined).map((s) => s.tenant));
    expect([...tenants]).toEqual([gym.tenantId]);
  });
});
