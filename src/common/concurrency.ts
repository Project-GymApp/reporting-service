import { ApiError } from './errors/api-error';

/** Opaque keyset cursors: [sortKey, id], base64url. */
export function encodeCursor(key: string, id: string): string {
  return Buffer.from(JSON.stringify([key, id])).toString('base64url');
}

export function decodeCursor(text: string | undefined): [string, string] | undefined {
  if (text === undefined) return undefined;
  try {
    const v = JSON.parse(Buffer.from(text, 'base64url').toString('utf8')) as unknown;
    if (Array.isArray(v) && v.length === 2 && typeof v[0] === 'string' && typeof v[1] === 'string') return [v[0], v[1]];
  } catch {
    // fall through
  }
  throw ApiError.badRequest(['cursor']);
}

/** The PostgreSQL error code of a failed query, if it has one. */
export const pgCode = (err: unknown): string | undefined => (err as { code?: string })?.code;
