import { asOwner } from '../support/db';
import { Gym } from '../support/gym';
import { RunningService } from '../support/service';
import { waitFor } from '../support/wait';

/** FR-011, research R-510: a file is kept 7 days after it is ready, then removed; its record stays. */
describe('export retention', () => {
  let service: RunningService;
  beforeAll(async () => (service = await RunningService.start({ RETENTION_SWEEP_MS: '300' })));
  afterAll(() => service.stop());

  it('expires a file ready for longer than the retention; the row is kept and the download is 410', async () => {
    const gym = await Gym.open(service);
    const req = await gym.call('POST', '/api/v1/exports', { report: 'CLIENTS', format: 'XLSX' });
    const id = req.body.exportId as string;
    await waitFor(async () => (await gym.call('GET', `/api/v1/exports/${id}`)).body.state === 'READY', 20_000);
    await asOwner(`UPDATE exports SET completed_at = now() - interval '8 days' WHERE id = $1`, [id]);
    await asOwner(`UPDATE export_jobs SET done_at = now() - interval '8 days' WHERE export_id = $1`, [id]);
    expect(await waitFor(async () => (await gym.call('GET', `/api/v1/exports/${id}`)).body.state === 'EXPIRED', 10_000)).toBe(true);
    const [row] = await asOwner<{ file: Buffer | null }>('SELECT file FROM exports WHERE id = $1', [id]);
    expect(row.file).toBeNull();
    expect((await gym.call('GET', `/api/v1/exports/${id}/file`)).status).toBe(410);
  });

  it('keeps a file younger than the retention', async () => {
    const gym = await Gym.open(service);
    const req = await gym.call('POST', '/api/v1/exports', { report: 'CLIENTS', format: 'PDF' });
    await waitFor(async () => (await gym.call('GET', `/api/v1/exports/${req.body.exportId}`)).body.state === 'READY', 20_000);
    await new Promise((r) => setTimeout(r, 1000));
    expect((await gym.call('GET', `/api/v1/exports/${req.body.exportId}/file`)).status).toBe(200);
  });
});
