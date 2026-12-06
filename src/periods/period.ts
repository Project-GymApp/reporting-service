import { ApiError } from '../common/errors/api-error';
import { addDuration, localDate, midnightIn } from './duration';
import type { Period } from './interfaces/period.interface';

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parse(text: string, field: string) {
  const m = DATE.exec(text);
  const d = m && { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
  if (!d || d.m < 1 || d.m > 12 || d.d < 1 || d.d > new Date(Date.UTC(d.y, d.m, 0)).getUTCDate()) throw ApiError.badRequest([field]);
  return d;
}

const fmt = (d: { y: number; m: number; d: number }) => `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`;

export function resolvePeriod(timezone: string, from?: string, to?: string, now = new Date()): Period {
  const today = localDate(now, timezone);
  const start = from ? parse(from, 'from') : { y: today.y, m: today.m, d: 1 };
  const end = to ? parse(to, 'to') : addDuration(addDuration({ y: start.y, m: start.m, d: 1 }, 1, 'MONTH'), -1, 'DAY');
  if (fmt(end) < fmt(start)) throw ApiError.badRequest(['to']);
  if (fmt(start) > fmt(today)) throw ApiError.badRequest(['from']);
  return {
    from: fmt(start),
    to: fmt(end),
    timezone,
    fromInstant: midnightIn(start, timezone).toISOString(),
    toInstant: midnightIn(addDuration(end, 1, 'DAY'), timezone).toISOString(),
  };
}

/** The next `days` days from now, for "ending soon". */
export function nextDays(days: number, now = new Date()): { from: string; to: string } {
  return { from: now.toISOString(), to: new Date(now.getTime() + days * 86_400_000).toISOString() };
}
