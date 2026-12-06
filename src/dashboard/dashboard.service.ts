import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../config/app-config';
import { type Period } from '../periods/interfaces/period.interface';
import { nextDays, resolvePeriod } from '../periods/period';
import { type Figure } from '../common/interfaces/figure.interface';
import { can } from '../common/permissions';
import type { Session } from '../common/interfaces/session.interface';
import { PeopleClient } from '../clients/people.client';
import { OrganizationClient } from '../clients/organization.client';
import { BillingClient } from '../clients/billing.client';
import { AuditClient } from '../clients/audit.client';
import type { DashboardQueryDto } from './dto/dashboard-query.dto';

type Scope = 'gym' | 'branch';
type Card = { available: false; scope: Scope } | ({ available: true; scope: Scope } & Record<string, unknown>);

const ENDING_SOON_DAYS = 7;
const ACTIVITY_ITEMS = 20;

/**
 * The gym at a glance (US1, FR-001-FR-003, research R-505, R-506). Each card is
 * composed on its own, in parallel, within one deadline; a card whose source
 * cannot answer in time is `available: false` with no value - never zero. A
 * card the session may not see is left out, not refused.
 */
@Injectable()
export class DashboardService {
  constructor(
    private readonly people: PeopleClient,
    private readonly organization: OrganizationClient,
    private readonly billing: BillingClient,
    private readonly audit: AuditClient,
    private readonly config: ConfigService<AppConfig, true>,
  ) {}

  async dashboard(s: Session, q: DashboardQueryDto) {
    const deadline = Date.now() + this.config.get('CARD_TIMEOUT_MS', { infer: true });
    const left = () => Math.max(1, deadline - Date.now());
    const t = s.tenantId;
    const branch = q.branchId;
    const scope: Scope = branch ? 'branch' : 'gym';

    // The period needs the gym's timezone; a bad period is the caller's error, not a missing card.
    const periodP: Promise<Period | null> = this.organization
      .configuration(t, s.token, left())
      .then((c) => resolvePeriod(c.timezone, q.from, q.to))
      .catch((err: { status?: number }) => {
        if (err?.status === 400) throw err;
        return null;
      });
    const needPeriod = async () => {
      const p = await periodP;
      if (!p) throw new Error('no period');
      return p;
    };

    const cards: Array<[Figure, string, () => Promise<Record<string, unknown>>, Scope]> = [
      ['activeClients', 'activeClients', async () => {
        const { groups } = await this.people.clientCounts(t, branch ? 'mainBranch' : 'none', left());
        return { value: groups.filter((g) => !branch || g.mainBranchId === branch).reduce((n, g) => n + g.active, 0) };
      }, scope],
      ['endingSoon', 'endingSoon', async () => {
        const window = nextDays(ENDING_SOON_DAYS);
        const page = await this.billing.expiring(t, { ...window, branchId: branch, limit: 50 }, left());
        const names = await this.people.names(t, page.items.map((i) => i.clientId), [], left());
        return { items: page.items.map((i) => ({ ...i, clientName: names.clients.get(i.clientId) ?? null })) };
      }, scope],
      ['revenue', 'revenue', async () => {
        const p = await needPeriod();
        const r = await this.billing.revenue(t, { from: p.fromInstant, to: p.toInstant, branchId: branch, groupBy: 'none' }, left());
        return { totals: r.totals };
      }, scope],
      ['newEnrollments', 'newEnrollments', async () => {
        const p = await needPeriod();
        const r = await this.billing.enrollments(t, { from: p.fromInstant, to: p.toInstant, branchId: branch, limit: 1 }, left());
        return { value: r.count };
      }, scope],
      ['recentActivity', 'recentActivity', async () => {
        const page = await this.audit.activity(t, ACTIVITY_ITEMS, left());
        // Names are labels: without People the entries still show, with no name.
        const staffIds = page.items.flatMap((i) => (i.staffId ? [i.staffId] : []));
        const names = await this.people.names(t, [], staffIds, left()).catch(() => null);
        return {
          items: page.items.map((i) => ({
            occurredAt: i.occurredAt, action: i.action, description: i.description, actorType: i.actorType,
            staffId: i.staffId, staffName: i.staffId ? (names?.staff.get(i.staffId) ?? null) : null,
          })),
        };
      }, 'gym'],
    ];

    const visible = cards.filter(([figure]) => can(s, figure));
    const settled = await Promise.all(visible.map(async ([, name, compute, cardScope]): Promise<[string, Card]> => {
      try {
        const value = await withDeadline(compute(), left());
        return [name, { available: true, ...value, scope: cardScope }];
      } catch {
        return [name, { available: false, scope: cardScope }];
      }
    }));
    const period = await periodP;
    return {
      period: period && { from: period.from, to: period.to, timezone: period.timezone },
      branchId: branch ?? null,
      cards: Object.fromEntries(settled),
    };
  }
}

/** Rejects when `ms` passes first; the late answer is ignored. */
function withDeadline<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('deadline')), ms);
  });
  work.catch(() => undefined);
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}
