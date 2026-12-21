import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { decodeJwt } from 'jose';

/**
 * Stand-ins for every contract Reporting reads (contracts/sources.md), on one
 * port under four prefixes. Each answers like its owner: a service token for its
 * audience with the gym in `X-Virtue-Tenant-Id`, or - for C6 - a forwarded staff
 * session. Another gym's records never appear. A test sets the world per gym and
 * the failures (`down`, `slow`), and reads what was asked (`seen`).
 */
export type Source = 'people' | 'organization' | 'billing' | 'audit';

export interface Client { tenantId: string; displayName: string; status: 'ACTIVE' | 'INACTIVE'; mainBranchId: string | null; registrationDate: string }
export interface Membership { tenantId: string; membershipId: string; clientId: string; planName: string; origin: 'ENROLLMENT' | 'RENEWAL'; startsAt: string; endsAt: string; status: 'ACTIVE' | 'EXPIRED' | 'ENDED'; endedAt?: string; soldAtBranchId: string }
export interface Payment { tenantId: string; paymentId: string; clientId: string; amount: number; currency: string; paidAt: string; paymentMethodName: string; branchId: string | null; receivedByStaffId: string; receiptNumber: number }
export interface Enrollment { tenantId: string; enrollmentId: string; clientId: string; branchId: string; enrolledAt: string }

export interface Seen { source: Source; method: string; path: string; authorization?: string; tenant?: string }

export class FakeSources {
  private server?: Server;
  port = 0;
  readonly down = new Set<Source>();
  /** Sources that answer 200 with a body that is not their contract's. */
  readonly garbled = new Set<Source>();
  readonly slow = new Map<Source, number>();
  readonly seen: Seen[] = [];
  /** Requests being answered now, and the most at once since last reset, per source. */
  readonly inFlight = new Map<Source, number>();
  readonly maxInFlight = new Map<Source, number>();
  /** Extra fields People would never send under C22 - Reporting must still drop them (Q2). */
  leakContactFields = false;

  readonly clients = new Map<string, Client>();
  readonly staff = new Map<string, { tenantId: string; displayName: string }>();
  readonly branches = new Map<string, { tenantId: string; name: string; status: string; city: string | null }>();
  readonly configurations = new Map<string, { currency: string; timezone: string }>();
  readonly memberships: Membership[] = [];
  readonly payments: Payment[] = [];
  readonly enrollments: Enrollment[] = [];
  readonly activity = new Map<string, Array<{ id: string; action: string; actorType: 'STAFF' | 'SYSTEM' | 'CLIENT' | 'VIRTUE'; staffId: string | null; description: string; occurredAt: string }>>();

  static async start(): Promise<FakeSources> {
    const f = new FakeSources();
    // A caller that gives up on a slow answer aborts the request: nothing to answer then.
    const server = createServer((req, res) => {
      const source = (req.url ?? '/').split('/')[1] as Source;
      const now = (f.inFlight.get(source) ?? 0) + 1;
      f.inFlight.set(source, now);
      f.maxInFlight.set(source, Math.max(now, f.maxInFlight.get(source) ?? 0));
      res.on('close', () => f.inFlight.set(source, (f.inFlight.get(source) ?? 1) - 1));
      void f.handle(req, res).catch(() => res.destroy());
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    f.port = (server.address() as AddressInfo).port;
    f.server = server;
    return f;
  }

  url(source: Source): string {
    return `http://127.0.0.1:${this.port}/${source}`;
  }

  async stop(): Promise<void> {
    const s = this.server;
    this.server = undefined;
    if (s) await new Promise<void>((resolve) => { s.closeAllConnections(); s.close(() => resolve()); });
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://x');
    const [, prefix, ...rest] = url.pathname.split('/');
    const source = prefix as Source;
    const path = '/' + rest.join('/');
    const tenant = req.headers['x-virtue-tenant-id'] as string | undefined;
    this.seen.push({ source, method: req.method ?? 'GET', path: path + url.search, authorization: req.headers.authorization, tenant });
    if (this.down.has(source)) return void req.socket.destroy();
    const delay = this.slow.get(source);
    if (delay) await new Promise((r) => setTimeout(r, delay));
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    const json = (status: number, payload?: unknown) =>
      void res.writeHead(status, { 'content-type': 'application/json' }).end(payload === undefined ? '' : JSON.stringify(payload));
    if (this.garbled.has(source)) return json(200, { items: 'not a list' });

    let claims: Record<string, unknown> = {};
    try {
      claims = decodeJwt((req.headers.authorization ?? '').replace(/^Bearer /, '')) as Record<string, unknown>;
    } catch {
      return json(401);
    }
    const q = url.searchParams;
    const service = (scope: string) =>
      claims.token_use === 'service' && claims.aud === source && String(claims.scope ?? '').split(' ').includes(scope) && !!tenant;
    const page = <T>(items: T[]) => {
      const limit = Number(q.get('limit') ?? 50);
      const start = Number(q.get('cursor') ?? 0);
      const next = start + limit < items.length ? String(start + limit) : null;
      return { items: items.slice(start, start + limit), nextCursor: next };
    };
    const inPeriod = (t: string) => t >= (q.get('from') ?? '') && t < (q.get('to') ?? '￿');

    if (source === 'organization' && path === '/internal/v1/configuration') {
      if (claims.token_use !== undefined || typeof claims.tenant !== 'string') return json(401);
      return json(200, { currency: 'COP', timezone: 'America/Bogota', enrollmentFee: 50000, ...this.configurations.get(claims.tenant) });
    }
    if (source === 'organization' && path === '/internal/v1/branches') {
      if (!service('organization:branches-list')) return json(401);
      const items = [...this.branches.entries()].filter(([, b]) => b.tenantId === tenant)
        .map(([branchId, b]) => ({ branchId, name: b.name, status: b.status, city: b.city }))
        .sort((a, b) => a.name.localeCompare(b.name));
      return json(200, page(items));
    }
    if (source === 'people' && path === '/internal/v1/people/summaries') {
      if (!service('people:person-summaries')) return json(401);
      const clients = ((body.clientIds as string[]) ?? []).flatMap((id) => {
        const c = this.clients.get(id);
        return c && c.tenantId === tenant ? [{ clientId: id, displayName: c.displayName, status: c.status, mainBranchId: c.mainBranchId }] : [];
      });
      const staff = ((body.staffIds as string[]) ?? []).flatMap((id) => {
        const s = this.staff.get(id);
        return s && s.tenantId === tenant ? [{ staffId: id, displayName: s.displayName, status: 'ACTIVE' }] : [];
      });
      return json(200, { clients, staff });
    }
    if (source === 'people' && path === '/internal/v1/clients') {
      if (!service('people:clients-list')) return json(401);
      const items = [...this.clients.entries()]
        .filter(([, c]) => c.tenantId === tenant && (!q.get('status') || c.status === q.get('status')) && (!q.get('mainBranchId') || c.mainBranchId === q.get('mainBranchId')))
        .map(([clientId, c]) => ({ clientId, displayName: c.displayName, status: c.status, mainBranchId: c.mainBranchId, registrationDate: c.registrationDate,
          ...(this.leakContactFields ? { email: 'leak@example.com', phone: '3001234567', documentNumber: '123' } : {}) }))
        .sort((a, b) => a.displayName.localeCompare(b.displayName) || a.clientId.localeCompare(b.clientId));
      return json(200, page(items));
    }
    if (source === 'people' && path === '/internal/v1/clients/counts') {
      if (!service('people:clients-list')) return json(401);
      const groups = new Map<string, { mainBranchId: string | null; active: number; inactive: number }>();
      for (const c of this.clients.values()) {
        if (c.tenantId !== tenant) continue;
        const key = q.get('groupBy') === 'mainBranch' ? String(c.mainBranchId) : 'all';
        const g = groups.get(key) ?? { mainBranchId: q.get('groupBy') === 'mainBranch' ? c.mainBranchId : null, active: 0, inactive: 0 };
        if (c.status === 'ACTIVE') g.active++;
        else g.inactive++;
        groups.set(key, g);
      }
      return json(200, { groups: [...groups.values()] });
    }

    const mine = <T extends { tenantId: string }>(xs: T[]) => xs.filter((x) => x.tenantId === tenant);
    const strip = <T extends { tenantId: string }>(x: T) => { const { tenantId: _t, ...r } = x; return r; };
    if (source === 'billing' && path === '/internal/v1/memberships/expiring') {
      if (!service('billing:expiring-memberships')) return json(401);
      const items = mine(this.memberships).filter((m) => m.status === 'ACTIVE' && inPeriod(m.endsAt) && (!q.get('branchId') || m.soldAtBranchId === q.get('branchId')))
        .sort((a, b) => a.endsAt.localeCompare(b.endsAt)).map((m) => ({ membershipId: m.membershipId, clientId: m.clientId, endsAt: m.endsAt }));
      return json(200, page(items));
    }
    const paymentsIn = () => mine(this.payments).filter((p) => inPeriod(p.paidAt) && (!q.get('branchId') || p.branchId === q.get('branchId')));
    if (source === 'billing' && path === '/internal/v1/payments') {
      if (!service('billing:payments')) return json(401);
      return json(200, page(paymentsIn().sort((a, b) => a.paidAt.localeCompare(b.paidAt)).map(strip)));
    }
    if (source === 'billing' && path === '/internal/v1/revenue/summary') {
      if (!service('billing:payments')) return json(401);
      const by = q.get('groupBy');
      const totals = new Map<string, number>();
      const groups = new Map<string, { key: string | null; currency: string; total: number }>();
      for (const p of paymentsIn()) {
        totals.set(p.currency, (totals.get(p.currency) ?? 0) + Math.round(p.amount * 100));
        if (by === 'method' || by === 'branch') {
          const key = by === 'method' ? p.paymentMethodName : p.branchId;
          const k = `${key}|${p.currency}`;
          const g = groups.get(k) ?? { key, currency: p.currency, total: 0 };
          g.total += Math.round(p.amount * 100);
          groups.set(k, g);
        }
      }
      return json(200, {
        totals: [...totals.entries()].map(([currency, cents]) => ({ currency, total: cents / 100 })),
        groups: [...groups.values()].map((g) => ({ ...g, total: g.total / 100 })),
      });
    }
    if (source === 'billing' && path === '/internal/v1/enrollments') {
      if (!service('billing:enrollments')) return json(401);
      const items = mine(this.enrollments).filter((e) => inPeriod(e.enrolledAt) && (!q.get('branchId') || e.branchId === q.get('branchId'))).map(strip);
      return json(200, { count: items.length, ...page(items) });
    }
    if (source === 'billing' && path === '/internal/v1/memberships/movements') {
      if (!service('billing:movements')) return json(401);
      const groups = new Map<string, { planName: string; enrollments: number; renewals: number; ended: number; expired: number }>();
      const g = (plan: string) => groups.get(plan) ?? groups.set(plan, { planName: plan, enrollments: 0, renewals: 0, ended: 0, expired: 0 }).get(plan)!;
      for (const m of mine(this.memberships)) {
        if (q.get('branchId') && m.soldAtBranchId !== q.get('branchId')) continue;
        if (inPeriod(m.startsAt)) g(m.planName)[m.origin === 'ENROLLMENT' ? 'enrollments' : 'renewals']++;
        if (m.status === 'ENDED' && m.endedAt && inPeriod(m.endedAt)) g(m.planName).ended++;
        if (m.status === 'EXPIRED' && inPeriod(m.endsAt)) g(m.planName).expired++;
      }
      return json(200, { groups: [...groups.values()].sort((a, b) => a.planName.localeCompare(b.planName)) });
    }
    if (source === 'billing' && path === '/internal/v1/clients/active-memberships') {
      if (!service('billing:client-memberships')) return json(401);
      const ids = new Set((body.clientIds as string[]) ?? []);
      const items = mine(this.memberships).filter((m) => m.status === 'ACTIVE' && ids.has(m.clientId))
        .map((m) => ({ clientId: m.clientId, membershipId: m.membershipId, planName: m.planName, endsAt: m.endsAt }));
      return json(200, { items });
    }
    if (source === 'audit' && path === '/internal/v1/activity') {
      if (!service('audit:activity-read')) return json(401);
      const items = [...(this.activity.get(tenant!) ?? [])].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
      return json(200, page(items));
    }
    return json(404);
  }

  // --- World builders ---------------------------------------------------------------

  branch(tenantId: string, name: string, status = 'ACTIVE'): string {
    const id = randomUUID();
    this.branches.set(id, { tenantId, name, status, city: 'Bogotá' });
    return id;
  }

  client(tenantId: string, displayName: string, mainBranchId: string | null, status: 'ACTIVE' | 'INACTIVE' = 'ACTIVE', registrationDate = '2026-01-15'): string {
    const id = randomUUID();
    this.clients.set(id, { tenantId, displayName, status, mainBranchId, registrationDate });
    return id;
  }
}
