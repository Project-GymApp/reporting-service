import ExcelJS from 'exceljs';
import { asOwner } from '../support/db';
import { Gym } from '../support/gym';
import { RunningService } from '../support/service';
import { waitFor } from '../support/wait';

describe('exports', () => {
  let service: RunningService;
  beforeAll(async () => (service = await RunningService.start({ EXPORT_MAX_ROWS: '5' })));
  afterAll(() => service.stop());

  const ready = (gym: Gym, id: string) =>
    waitFor(async () => {
      const r = await gym.call('GET', `/api/v1/exports/${id}`);
      return ['READY', 'FAILED'].includes(r.body.state) ? r.body : undefined;
    }, 20_000, 100);

  async function sheet(buf: Buffer): Promise<unknown[][]> {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const rows: unknown[][] = [];
    wb.worksheets[0].eachRow((row) => rows.push((row.values as unknown[]).slice(1)));
    return rows;
  }

  it('accepts at once, then produces a spreadsheet with exactly the screen\'s rows and totals', async () => {
    const gym = await Gym.open(service);
    const t0 = Date.now();
    const req = await gym.call('POST', '/api/v1/exports', { report: 'PAYMENTS', format: 'XLSX', filters: { branchId: gym.norte } });
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(req.status).toBe(202);
    expect(req.body).toMatchObject({ state: 'PENDING' });
    const done = await ready(gym, req.body.exportId);
    expect(done).toMatchObject({ state: 'READY', rowCount: 2, format: 'XLSX' });

    const file = await gym.call('GET', `/api/v1/exports/${req.body.exportId}/file`);
    expect(file.status).toBe(200);
    expect(file.disposition).toMatch(/attachment; filename="pagos-\d{4}-\d{2}-\d{2}\.xlsx"/);
    const rows = await sheet(file.raw);
    const screen = (await gym.call('GET', `/api/v1/reports/payments?branchId=${gym.norte}`)).body;
    expect(rows[0]).toEqual(['Fecha', 'Recibo', 'Cliente', 'Valor', 'Moneda', 'Método', 'Sede', 'Recibió']);
    expect(rows.slice(1, 3).map((r) => [r[2], r[3], r[5]])).toEqual(screen.rows.map((x: { clientName: string; amount: number; paymentMethodName: string }) => [x.clientName, x.amount, x.paymentMethodName]));
    expect(rows).toHaveLength(4);
    expect([rows[3][0], rows[3][3], rows[3][4]]).toEqual(['Total', 290000, 'COP']);
  });

  it('says a payment made online was received online (017)', async () => {
    const gym = await Gym.open(service);
    for (const p of service.sources.payments) if (p.tenantId === gym.tenantId) p.receivedByStaffId = null;
    const req = await gym.call('POST', '/api/v1/exports', { report: 'PAYMENTS', format: 'XLSX' });
    await ready(gym, req.body.exportId);
    const rows = await sheet((await gym.call('GET', `/api/v1/exports/${req.body.exportId}/file`)).raw);
    expect(rows.slice(1, 4).map((r) => r[7])).toEqual(['En línea', 'En línea', 'En línea']);
  });

  it('produces a PDF for every report', async () => {
    const gym = await Gym.open(service);
    for (const report of ['PAYMENTS', 'MEMBERSHIPS', 'CLIENTS', 'BRANCHES']) {
      const req = await gym.call('POST', '/api/v1/exports', { report, format: 'PDF' });
      const done = await ready(gym, req.body.exportId);
      expect([report, done.state]).toEqual([report, 'READY']);
      const file = await gym.call('GET', `/api/v1/exports/${req.body.exportId}/file`);
      expect(file.raw.subarray(0, 5).toString()).toBe('%PDF-');
      expect(file.type).toBe('application/pdf');
    }
  });

  it('the clients export carries Q2\'s fields only', async () => {
    const gym = await Gym.open(service);
    service.sources.leakContactFields = true;
    try {
      const req = await gym.call('POST', '/api/v1/exports', { report: 'CLIENTS', format: 'XLSX' });
      await ready(gym, req.body.exportId);
      const rows = await sheet((await gym.call('GET', `/api/v1/exports/${req.body.exportId}/file`)).raw);
      expect(rows[0]).toEqual(['Nombre', 'Estado', 'Sede principal', 'Registro', 'Plan activo', 'Vence']);
      expect(JSON.stringify(rows)).not.toMatch(/leak@example|3001234567/);
    } finally {
      service.sources.leakContactFields = false;
    }
  });

  it('lists the gym\'s exports with their state; a file not ready is 409', async () => {
    const gym = await Gym.open(service);
    service.sources.slow.set('billing', 800);
    try {
      const req = await gym.call('POST', '/api/v1/exports', { report: 'PAYMENTS', format: 'PDF' });
      expect((await gym.call('GET', `/api/v1/exports/${req.body.exportId}/file`)).status).toBe(409);
      const list = (await gym.call('GET', '/api/v1/exports')).body.items;
      expect(list[0]).toMatchObject({ exportId: req.body.exportId, report: 'PAYMENTS', format: 'PDF', requestedBy: gym.staffId });
      await ready(gym, req.body.exportId);
    } finally {
      service.sources.slow.clear();
    }
  });

  it('a source down fails the export with no file - never a partial one', async () => {
    const gym = await Gym.open(service);
    service.sources.slow.set('billing', 300);
    const req = await gym.call('POST', '/api/v1/exports', { report: 'PAYMENTS', format: 'XLSX' });
    service.sources.down.add('billing');
    try {
      const done = await ready(gym, req.body.exportId);
      expect(done).toMatchObject({ state: 'FAILED', failure: 'source-unavailable' });
      const [row] = await asOwner<{ file: Buffer | null }>('SELECT file FROM exports WHERE id = $1', [req.body.exportId]);
      expect(row.file).toBeNull();
      expect((await gym.call('GET', `/api/v1/exports/${req.body.exportId}/file`)).status).toBe(409);
    } finally {
      service.sources.down.clear();
      service.sources.slow.clear();
    }
  });

  it('more rows than the cap fails as too-large', async () => {
    const gym = await Gym.open(service);
    for (let i = 0; i < 6; i++) service.sources.client(gym.tenantId, `Extra ${i}`, gym.norte);
    const req = await gym.call('POST', '/api/v1/exports', { report: 'CLIENTS', format: 'XLSX' });
    expect(await ready(gym, req.body.exportId)).toMatchObject({ state: 'FAILED', failure: 'too-large' });
  });

  it('one export runs per gym at a time; the others wait their turn', async () => {
    const gym = await Gym.open(service);
    service.sources.slow.set('people', 400);
    try {
      const ids = [];
      for (let i = 0; i < 3; i++) ids.push((await gym.call('POST', '/api/v1/exports', { report: 'CLIENTS', format: 'PDF' })).body.exportId);
      let maxRunning = 0;
      const done = await waitFor(async () => {
        const [{ n }] = await asOwner<{ n: number }>(`SELECT count(*)::int AS n FROM exports WHERE tenant_id = $1 AND state = 'RUNNING'`, [gym.tenantId]);
        maxRunning = Math.max(maxRunning, n);
        const [{ r }] = await asOwner<{ r: number }>(`SELECT count(*)::int AS r FROM exports WHERE tenant_id = $1 AND state = 'READY'`, [gym.tenantId]);
        return r === 3;
      }, 20_000, 50);
      expect(done).toBe(true);
      expect(maxRunning).toBe(1);
    } finally {
      service.sources.slow.clear();
    }
  });

  it('an export a vanished worker left running is taken up again', async () => {
    const gym = await Gym.open(service);
    const req = await gym.call('POST', '/api/v1/exports', { report: 'CLIENTS', format: 'XLSX' });
    await ready(gym, req.body.exportId);
    await asOwner(`UPDATE exports SET state = 'RUNNING', file = NULL, file_name = NULL, row_count = NULL, started_at = now() - interval '11 minutes' WHERE id = $1`, [req.body.exportId]);
    await asOwner(`UPDATE export_jobs SET done_at = NULL, started_at = now() - interval '11 minutes' WHERE export_id = $1`, [req.body.exportId]);
    expect(await ready(gym, req.body.exportId)).toMatchObject({ state: 'READY' });
  });

  it('the download re-checks permissions with the current session', async () => {
    const gym = await Gym.open(service);
    const req = await gym.call('POST', '/api/v1/exports', { report: 'PAYMENTS', format: 'XLSX' });
    await ready(gym, req.body.exportId);
    const lost = await gym.as(['clients.read', 'memberships.read']);
    expect((await lost.call('GET', `/api/v1/exports/${req.body.exportId}/file`)).status).toBe(403);
  });

  it('refuses a malformed request', async () => {
    const gym = await Gym.open(service);
    expect((await gym.call('POST', '/api/v1/exports', { report: 'NOPE', format: 'XLSX' })).status).toBe(400);
    expect((await gym.call('POST', '/api/v1/exports', { report: 'PAYMENTS', format: 'CSV' })).status).toBe(400);
    expect((await gym.call('POST', '/api/v1/exports', { report: 'PAYMENTS', format: 'XLSX', filters: { from: '2026-02-30' } })).status).toBe(400);
  });
});
