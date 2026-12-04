import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiError } from '../common/error.filter';
import type { AppConfig } from '../config/app-config';
import { Metrics } from '../observability/metrics';
import { type Answer, getJson } from './http';
import { ServiceTokenClient } from './service-token.client';

/**
 * The other services' contracts this service reads, and nothing else of theirs
 * (contracts/sources.md, research R-503, R-504). Every call names the gym in
 * `X-Virtue-Tenant-Id` with a C21 token for the owner's audience - except C6,
 * which takes the staff session. One attempt, the caller's timeout: Reporting
 * degrades instead of retrying (001). Anything but a 200 is "unavailable".
 */
export type Source = 'people' | 'organization' | 'billing' | 'audit';

export interface Page<T> {
  readonly items: T[];
  readonly nextCursor: string | null;
}

export interface ClientRow {
  clientId: string;
  displayName: string;
  status: 'ACTIVE' | 'INACTIVE';
  mainBranchId: string | null;
  registrationDate: string;
}
export interface ClientCount {
  mainBranchId: string | null;
  active: number;
  inactive: number;
}
export interface BranchRow {
  branchId: string;
  name: string;
  status: string;
  city: string | null;
}
export interface Configuration {
  currency: string;
  timezone: string;
}
export interface Expiring {
  membershipId: string;
  clientId: string;
  endsAt: string;
}
export interface PaymentRow {
  paymentId: string;
  clientId: string;
  amount: number;
  currency: string;
  paidAt: string;
  paymentMethodName: string;
  branchId: string | null;
  receivedByStaffId: string;
  receiptNumber: number;
}
export interface Money {
  currency: string;
  total: number;
}
export interface Revenue {
  totals: Money[];
  groups: Array<{ key: string | null; currency: string; total: number }>;
}
export interface Enrollments {
  count: number;
  items: Array<{ enrollmentId: string; clientId: string; branchId: string; enrolledAt: string }>;
  nextCursor: string | null;
}
export interface Movement {
  planName: string;
  enrollments: number;
  renewals: number;
  ended: number;
  expired: number;
}
export interface ActiveMembership {
  clientId: string;
  membershipId: string;
  planName: string;
  endsAt: string;
}
export interface Activity {
  id: string;
  action: string;
  actorType: 'STAFF' | 'SYSTEM';
  staffId: string | null;
  description: string;
  occurredAt: string;
}
export interface Names {
  clients: Map<string, string>;
  staff: Map<string, string>;
}

const qs = (params: Record<string, string | number | boolean | null | undefined>): string => {
  const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '') as Array<[string, string]>;
  return entries.length ? `?${new URLSearchParams(entries.map(([k, v]): [string, string] => [k, String(v)])).toString()}` : '';
};

const SUMMARY_BATCH = 500;

@Injectable()
export class Sources {
  constructor(
    private readonly config: ConfigService<AppConfig, true>,
    private readonly tokens: ServiceTokenClient,
    private readonly metrics: Metrics,
  ) {}

  private base(source: Source): string {
    const key = { people: 'PEOPLE_BASE_URL', organization: 'ORGANIZATION_BASE_URL', billing: 'BILLING_BASE_URL', audit: 'AUDIT_BASE_URL' } as const;
    return this.config.get(key[source], { infer: true });
  }

  /** One read, 200 or `503`; `auth` is a service token for `source`'s audience, or a staff session to forward. */
  private async read<T>(source: Source, path: string, tenantId: string, timeoutMs: number, opts: { session?: string; body?: unknown } = {}): Promise<T> {
    let answer: Answer;
    try {
      const authorization = `Bearer ${opts.session ?? (await this.tokens.token(source))}`;
      answer = await getJson(`${this.base(source)}${path}`, {
        dependency: source,
        timeoutMs,
        retries: 0,
        headers: { authorization, ...(opts.session ? {} : { 'X-Virtue-Tenant-Id': tenantId }) },
        body: opts.body,
      });
    } catch (err) {
      this.metrics.source(source, 'unavailable');
      throw err;
    }
    if (answer.status !== 200) {
      this.metrics.source(source, 'refused');
      throw ApiError.dependencyUnavailable();
    }
    this.metrics.source(source, 'ok');
    return answer.body as T;
  }

  // --- People ---------------------------------------------------------------------------

  /** C3, batched by 500. Unknown ids are simply absent. */
  async names(tenantId: string, clientIds: string[], staffIds: string[], timeoutMs: number): Promise<Names> {
    const out: Names = { clients: new Map(), staff: new Map() };
    const c = [...new Set(clientIds)];
    const s = [...new Set(staffIds)];
    for (let i = 0; i < Math.max(c.length, s.length); i += SUMMARY_BATCH) {
      const body = { clientIds: c.slice(i, i + SUMMARY_BATCH), staffIds: s.slice(i, i + SUMMARY_BATCH) };
      const r = await this.read<{ clients?: Array<{ clientId: string; displayName: string }>; staff?: Array<{ staffId: string; displayName: string }> }>(
        'people', '/internal/v1/people/summaries', tenantId, timeoutMs, { body });
      for (const x of r.clients ?? []) out.clients.set(x.clientId, x.displayName);
      for (const x of r.staff ?? []) out.staff.set(x.staffId, x.displayName);
    }
    return out;
  }

  /** C22 list. */
  clients(tenantId: string, q: { status?: string; mainBranchId?: string; cursor?: string; limit?: number }, timeoutMs: number): Promise<Page<ClientRow>> {
    return this.read('people', `/internal/v1/clients${qs(q)}`, tenantId, timeoutMs);
  }

  /** C22 counts. */
  clientCounts(tenantId: string, groupBy: 'mainBranch' | 'none', timeoutMs: number): Promise<{ groups: ClientCount[] }> {
    return this.read('people', `/internal/v1/clients/counts${qs({ groupBy })}`, tenantId, timeoutMs);
  }

  // --- Organization ---------------------------------------------------------------------

  /** C6, with the staff session (001 C21). */
  configuration(tenantId: string, session: string, timeoutMs: number): Promise<Configuration> {
    return this.read('organization', '/internal/v1/configuration', tenantId, timeoutMs, { session });
  }

  /** C23. */
  branches(tenantId: string, cursor: string | undefined, timeoutMs: number): Promise<Page<BranchRow>> {
    return this.read('organization', `/internal/v1/branches${qs({ limit: 200, cursor })}`, tenantId, timeoutMs);
  }

  // --- Membership & Billing --------------------------------------------------------------

  /** C15. */
  expiring(tenantId: string, q: { from: string; to: string; branchId?: string; cursor?: string; limit?: number }, timeoutMs: number): Promise<Page<Expiring>> {
    return this.read('billing', `/internal/v1/memberships/expiring${qs(q)}`, tenantId, timeoutMs);
  }

  /** C16 payments, with branch of sale and staff (009 amendment). */
  payments(tenantId: string, q: { from: string; to: string; branchId?: string; cursor?: string; limit?: number }, timeoutMs: number): Promise<Page<PaymentRow>> {
    return this.read('billing', `/internal/v1/payments${qs(q)}`, tenantId, timeoutMs);
  }

  /** C16 revenue, per currency; `branch` is the branch of sale (Clarification Q3). */
  revenue(tenantId: string, q: { from: string; to: string; branchId?: string; groupBy: 'method' | 'branch' | 'none' }, timeoutMs: number): Promise<Revenue> {
    return this.read('billing', `/internal/v1/revenue/summary${qs({ ...q, perCurrency: true })}`, tenantId, timeoutMs);
  }

  /** C24. */
  enrollments(tenantId: string, q: { from: string; to: string; branchId?: string; cursor?: string; limit?: number }, timeoutMs: number): Promise<Enrollments> {
    return this.read('billing', `/internal/v1/enrollments${qs(q)}`, tenantId, timeoutMs);
  }

  /** C25. */
  movements(tenantId: string, q: { from: string; to: string; branchId?: string }, timeoutMs: number): Promise<{ groups: Movement[] }> {
    return this.read('billing', `/internal/v1/memberships/movements${qs({ ...q, groupBy: 'plan' })}`, tenantId, timeoutMs);
  }

  /** C26, batched by 500. */
  async activeMemberships(tenantId: string, clientIds: string[], timeoutMs: number): Promise<Map<string, ActiveMembership>> {
    const out = new Map<string, ActiveMembership>();
    for (let i = 0; i < clientIds.length; i += SUMMARY_BATCH) {
      const r = await this.read<{ items: ActiveMembership[] }>('billing', '/internal/v1/clients/active-memberships', tenantId, timeoutMs, {
        body: { clientIds: clientIds.slice(i, i + SUMMARY_BATCH) },
      });
      for (const m of r.items) out.set(m.clientId, m);
    }
    return out;
  }

  // --- Audit ----------------------------------------------------------------------------

  /** C17. */
  activity(tenantId: string, limit: number, timeoutMs: number): Promise<Page<Activity>> {
    return this.read('audit', `/internal/v1/activity${qs({ limit })}`, tenantId, timeoutMs);
  }
}

/** Every page of a paged source, one after another (FR-012: bounded load), up to `max` items. */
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
