import type { Request } from 'express';

/** A verified staff session. */
export interface Session {
  readonly tenantId: string;
  readonly staffId: string;
  readonly perms: readonly string[];
  /** The raw token, forwarded to Organization's C6 (research R-504). */
  readonly token: string;
}

/** A request that passed the session guard. */
export type AuthenticatedRequest = Request & { auth: Session };
