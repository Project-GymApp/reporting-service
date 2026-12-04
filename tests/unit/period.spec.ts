import { resolvePeriod } from '../../src/periods/period';

const BOGOTA = 'America/Bogota';
const NOW = new Date('2026-12-03T15:00:00Z');

describe('periods (research R-507)', () => {
  it('defaults to the current month in the gym\'s timezone', () => {
    expect(resolvePeriod(BOGOTA, undefined, undefined, NOW)).toEqual({
      from: '2026-12-01', to: '2026-12-31', timezone: BOGOTA,
      fromInstant: '2026-12-01T05:00:00.000Z', toInstant: '2027-01-01T05:00:00.000Z',
    });
  });

  it('a month boundary at local midnight, not UTC', () => {
    // 22:00 on Nov 30 in Bogota is already Dec 1 in UTC; the month is still November.
    expect(resolvePeriod(BOGOTA, undefined, undefined, new Date('2026-12-01T03:00:00Z')).from).toBe('2026-11-01');
  });

  it('takes given dates, both inclusive', () => {
    const p = resolvePeriod(BOGOTA, '2026-02-01', '2026-02-28', NOW);
    expect([p.fromInstant, p.toInstant]).toEqual(['2026-02-01T05:00:00.000Z', '2026-03-01T05:00:00.000Z']);
  });

  it('follows daylight saving', () => {
    const p = resolvePeriod('Europe/Madrid', '2026-03-01', '2026-03-31', NOW);
    expect([p.fromInstant, p.toInstant]).toEqual(['2026-02-28T23:00:00.000Z', '2026-03-31T22:00:00.000Z']);
  });

  it('refuses an end before the start, a future start, and malformed dates', () => {
    expect(() => resolvePeriod(BOGOTA, '2026-05-02', '2026-05-01', NOW)).toThrow();
    expect(() => resolvePeriod(BOGOTA, '2027-01-01', undefined, NOW)).toThrow();
    expect(() => resolvePeriod(BOGOTA, '2026-02-30', undefined, NOW)).toThrow();
    expect(() => resolvePeriod(BOGOTA, '26-1-1', undefined, NOW)).toThrow();
  });
});
