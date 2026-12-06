import type { Page } from './interfaces/page.interface';

/** Every page of a paged source, one after another so the load stays bounded, up to `max` items. */
export async function all<T>(fetch: (cursor: string | undefined) => Promise<Page<T>>, max: number): Promise<T[]> {
  const out: T[] = [];
  let cursor: string | undefined;
  do {
    const page = await fetch(cursor);
    out.push(...page.items);
    if (out.length > max) throw new TooLarge();
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  return out;
}

export class TooLarge extends Error {
  constructor() {
    super('too-large');
  }
}
