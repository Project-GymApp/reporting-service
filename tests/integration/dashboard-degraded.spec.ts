import { Gym } from '../support/gym';
import { RunningService } from '../support/service';

/** US1 AS-4, FR-003, SC-001, SC-007: a card whose source cannot answer is unavailable - never zero. */
describe('dashboard with a source down', () => {
  let service: RunningService;
  beforeAll(async () => (service = await RunningService.start()));
  afterAll(() => service.stop());

  const AFFECTS = {
    people: ['activeClients', 'endingSoon'],
    billing: ['endingSoon', 'revenue', 'newEnrollments'],
    audit: ['recentActivity'],
  } as const;

  it.each(Object.entries(AFFECTS))('%s down: its cards unavailable with no value, the rest shown, under 3 s', async (source, affected) => {
    const gym = await Gym.open(service);
    service.sources.down.add(source as 'people');
    try {
      const t0 = Date.now();
      const res = await gym.call('GET', '/api/v1/dashboard');
      expect(Date.now() - t0).toBeLessThan(3000);
      expect(res.status).toBe(200);
      for (const [name, card] of Object.entries(res.body.cards as Record<string, Record<string, unknown>>)) {
        if ((affected as readonly string[]).includes(name)) expect([name, card]).toEqual([name, { available: false, scope: expect.any(String) }]);
        else expect([name, card.available]).toEqual([name, true]);
      }
    } finally {
      service.sources.down.clear();
    }
  });

  it('a source answering what cannot be read is as if down: its card unavailable, the rest shown', async () => {
    const gym = await Gym.open(service);
    service.sources.garbled.add('audit');
    try {
      const res = await gym.call('GET', '/api/v1/dashboard');
      expect(res.status).toBe(200);
      expect(res.body.cards.recentActivity).toEqual({ available: false, scope: expect.any(String) });
      expect(res.body.cards.activeClients.available).toBe(true);
    } finally {
      service.sources.garbled.clear();
    }
  });

  it('a source slower than the card budget is unavailable, and the dashboard still answers within 3 s', async () => {
    const gym = await Gym.open(service);
    service.sources.slow.set('billing', 2500);
    try {
      const t0 = Date.now();
      const res = await gym.call('GET', '/api/v1/dashboard');
      expect(Date.now() - t0).toBeLessThan(3000);
      expect(res.body.cards.revenue).toEqual({ available: false, scope: 'gym' });
      expect(res.body.cards.activeClients.available).toBe(true);
    } finally {
      service.sources.slow.clear();
    }
  });

  it('with Organization down (no timezone) the cards needing a period are unavailable, the rest shown', async () => {
    const gym = await Gym.open(service);
    service.sources.down.add('organization');
    try {
      const res = await gym.call('GET', '/api/v1/dashboard');
      expect(res.status).toBe(200);
      expect(res.body.period).toBeNull();
      expect(res.body.cards.revenue).toEqual({ available: false, scope: 'gym' });
      expect(res.body.cards.newEnrollments).toEqual({ available: false, scope: 'gym' });
      expect(res.body.cards.activeClients.available).toBe(true);
      expect(res.body.cards.endingSoon.available).toBe(true);
    } finally {
      service.sources.down.clear();
    }
  });
});
