import { randomUUID } from 'node:crypto';
import ExcelJS from 'exceljs';
import { Gym } from '../support/gym';
import { RunningService } from '../support/service';
import { waitFor } from '../support/wait';

/** SC-001, SC-005, FR-012: the dashboard in under 3 s; a 10,000-row export in under 2 minutes, one request at a time. */
describe('performance', () => {
  let service: RunningService;
  beforeAll(async () => (service = await RunningService.start({ CARD_TIMEOUT_MS: '2500' })));
  afterAll(() => service.stop());

  it('the dashboard answers in under 3 s with every source taking 300 ms', async () => {
    const gym = await Gym.open(service);
    for (const s of ['people', 'organization', 'billing', 'audit'] as const) service.sources.slow.set(s, 300);
    try {
      const started = Date.now();
      const res = await gym.call('GET', '/api/v1/dashboard');
      const took = Date.now() - started;
      expect(res.status).toBe(200);
      expect(Object.values(res.body.cards as Record<string, { available: boolean }>).every((c) => c.available)).toBe(true);
      expect(took).toBeLessThan(3000);
    } finally {
      service.sources.slow.clear();
    }
  });

  it('a 10,000-row payments export is ready in under 2 minutes, asking Billing one request at a time', async () => {
    const gym = await Gym.open(service);
    const paidAt = new Date(Date.now() - 60_000).toISOString();
    for (let n = 0; n < 10_000 - 3; n++) {
      service.sources.payments.push({ tenantId: gym.tenantId, paymentId: randomUUID(), clientId: gym.ids.ana, amount: 1000, currency: 'COP', paidAt,
        paymentMethodName: 'Efectivo', branchId: gym.norte, receivedByStaffId: gym.staffId, receiptNumber: 100 + n });
    }
    service.sources.maxInFlight.clear();

    const started = Date.now();
    const req = await gym.call('POST', '/api/v1/exports', { report: 'PAYMENTS', format: 'XLSX' });
    expect(req.status).toBe(202);
    const done = await waitFor(async () => {
      const r = await gym.call('GET', `/api/v1/exports/${req.body.exportId}`);
      return ['READY', 'FAILED'].includes(r.body.state) ? r.body : undefined;
    }, 120_000, 250);
    const took = Date.now() - started;

    expect(done).toMatchObject({ state: 'READY', rowCount: 10_000 });
    expect(took).toBeLessThan(120_000);
    // FR-012: Billing is never asked twice at once by an export.
    expect(service.sources.maxInFlight.get('billing')).toBe(1);

    const file = await fetch(`${service.base}/api/v1/exports/${req.body.exportId}/file`, { headers: { authorization: `Bearer ${gym.token}` } });
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(Buffer.from(await file.arrayBuffer()) as unknown as ArrayBuffer);
    expect(book.worksheets[0].actualRowCount).toBeGreaterThanOrEqual(10_000);
  }, 150_000);
});
