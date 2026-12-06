import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../config/app-config';
import { type Period, nextDays, resolvePeriod } from '../periods/period';
import type { ReportKind } from '../security/permissions';
import type { Session } from '../security/session.guard';
import { type Money, type Names, Sources, all } from '../sources/sources';
import type { Paging } from './interfaces/paging.interface';
import type { ReportInput } from './interfaces/report-input.interface';
import type { Report } from './interfaces/report.interface';

const ENDING_SOON_DAYS = 7;

/**
 * The four basic reports (US2, FR-004-FR-007). Each is one row set, built here
 * and nowhere else, used by the screen (a page) and by exports (every row), so
 * the two cannot disagree (FR-010). Figures come from their owners; names are
 * labels - without People a report shows identifiers and says so.
 */
@Injectable()
export class ReportsService {
  constructor(
    private readonly sources: Sources,
    private readonly config: ConfigService<AppConfig, true>,
  ) {}

  private get timeout(): number {
    return this.config.get('REPORT_TIMEOUT_MS', { infer: true });
  }

  /** The period in the gym's timezone (C6 with the session) - for screens and for export requests. */
  async period(s: Session, from?: string, to?: string): Promise<Period> {
    const c = await this.sources.configuration(s.tenantId, s.token, this.timeout);
    return resolvePeriod(c.timezone, from, to);
  }

  async build(kind: ReportKind, input: ReportInput, paging: Paging, withNames = true): Promise<Report> {
    switch (kind) {
      case 'PAYMENTS': return this.payments(input, paging);
      case 'MEMBERSHIPS': return this.memberships(input, withNames);
      case 'CLIENTS': return this.clients(input, paging);
      case 'BRANCHES': return this.branches(input);
    }
  }

  private async names(tenantId: string, clientIds: string[], staffIds: string[]): Promise<Names | null> {
    try {
      return await this.sources.names(tenantId, clientIds, staffIds, this.timeout);
    } catch {
      return null;
    }
  }

  private async branchNames(tenantId: string): Promise<Map<string, { name: string; status: string }> | null> {
    try {
      const rows = await all((cursor) => this.sources.branches(tenantId, cursor, this.timeout), 10_000);
      return new Map(rows.map((b) => [b.branchId, { name: b.name, status: b.status }]));
    } catch {
      return null;
    }
  }

  private async payments(input: ReportInput, paging: Paging): Promise<Report> {
    const p = input.period!;
    const t = input.tenantId;
    const q = { from: p.fromInstant, to: p.toInstant, branchId: input.branchId };
    const page = paging.limit
      ? await this.sources.payments(t, { ...q, limit: paging.limit, cursor: paging.cursor }, this.timeout)
      : { items: await all((cursor) => this.sources.payments(t, { ...q, cursor, limit: 200 }, this.timeout), paging.maxRows), nextCursor: null };
    const [revenue, names, branches] = await Promise.all([
      this.sources.revenue(t, { ...q, groupBy: 'method' }, this.timeout),
      this.names(t, page.items.map((r) => r.clientId), page.items.map((r) => r.receivedByStaffId)),
      this.branchNames(t),
    ]);
    return {
      report: 'PAYMENTS',
      rows: page.items.map((r) => ({
        paidAt: r.paidAt, receiptNumber: r.receiptNumber, clientId: r.clientId, clientName: names?.clients.get(r.clientId) ?? null,
        amount: r.amount, currency: r.currency, paymentMethodName: r.paymentMethodName,
        branchId: r.branchId, branchName: r.branchId ? (branches?.get(r.branchId)?.name ?? null) : null,
        receivedByStaffId: r.receivedByStaffId, staffName: names?.staff.get(r.receivedByStaffId) ?? null,
      })),
      totals: {
        all: sortMoney(revenue.totals),
        byMethod: [...revenue.groups].sort((a, b) => String(a.key).localeCompare(String(b.key)) || a.currency.localeCompare(b.currency)),
      },
      nextCursor: page.nextCursor,
      namesAvailable: names !== null && branches !== null,
    };
  }

  private async memberships(input: ReportInput, withNames: boolean): Promise<Report> {
    const p = input.period!;
    const t = input.tenantId;
    const [movements, ending] = await Promise.all([
      this.sources.movements(t, { from: p.fromInstant, to: p.toInstant, branchId: input.branchId }, this.timeout),
      all((cursor) => this.sources.expiring(t, { ...nextDays(ENDING_SOON_DAYS), branchId: input.branchId, cursor, limit: 200 }, this.timeout), 10_000),
    ]);
    const names = withNames ? await this.names(t, ending.map((e) => e.clientId), []) : null;
    return {
      report: 'MEMBERSHIPS',
      rows: movements.groups.map((g) => ({ ...g })),
      byPlan: movements.groups,
      endingSoon: ending.map((e) => ({ ...e, clientName: names?.clients.get(e.clientId) ?? null })),
      namesAvailable: withNames && names !== null,
    };
  }

  private async clients(input: ReportInput, paging: Paging): Promise<Report> {
    const t = input.tenantId;
    const q = { status: input.status, mainBranchId: input.mainBranchId };
    const page = paging.limit
      ? await this.sources.clients(t, { ...q, limit: paging.limit, cursor: paging.cursor }, this.timeout)
      : { items: await all((cursor) => this.sources.clients(t, { ...q, cursor, limit: 200 }, this.timeout), paging.maxRows), nextCursor: null };
    const [active, branches] = await Promise.all([
      this.sources.activeMemberships(t, page.items.map((c) => c.clientId), this.timeout),
      this.branchNames(t),
    ]);
    return {
      report: 'CLIENTS',
      // Clarification Q2: exactly these fields - never a document, contact, birth date or custom field,
      // whatever a source might send.
      rows: page.items.map((c) => {
        const m = active.get(c.clientId);
        return {
          clientId: c.clientId,
          name: c.displayName,
          status: c.status,
          mainBranchId: c.mainBranchId,
          mainBranchName: c.mainBranchId ? (branches?.get(c.mainBranchId)?.name ?? null) : null,
          registrationDate: c.registrationDate,
          activeMembership: m ? { planName: m.planName, endsAt: m.endsAt } : null,
        };
      }),
      nextCursor: page.nextCursor,
      namesAvailable: branches !== null,
    };
  }

  private async branches(input: ReportInput): Promise<Report> {
    const p = input.period!;
    const t = input.tenantId;
    const [branches, counts, revenue] = await Promise.all([
      all((cursor) => this.sources.branches(t, cursor, this.timeout), 10_000),
      this.sources.clientCounts(t, 'mainBranch', this.timeout),
      this.sources.revenue(t, { from: p.fromInstant, to: p.toInstant, groupBy: 'branch' }, this.timeout),
    ]);
    const enrollments: number[] = [];
    // One branch after another: tens of branches, bounded load (FR-012).
    for (const b of branches) {
      enrollments.push((await this.sources.enrollments(t, { from: p.fromInstant, to: p.toInstant, branchId: b.branchId, limit: 1 }, this.timeout)).count);
    }
    const rows: Array<Record<string, unknown>> = branches.map((b, i) => ({
      branchId: b.branchId,
      name: b.name,
      status: b.status,
      activeClients: counts.groups.filter((g) => g.mainBranchId === b.branchId).reduce((n, g) => n + g.active, 0),
      newEnrollments: enrollments[i],
      revenue: sortMoney(revenue.groups.filter((g) => g.key === b.branchId).map(({ currency, total }) => ({ currency, total }))),
    }));
    // Revenue a source could not attribute to a known branch is shown, never dropped (FR-006).
    const known = new Set(branches.map((b) => b.branchId));
    const unattributed = revenue.groups.filter((g) => !known.has(String(g.key)));
    if (unattributed.length) {
      rows.push({ branchId: null, name: null, status: null, activeClients: null, newEnrollments: null, revenue: sortMoney(merge(unattributed)) });
    }
    return { report: 'BRANCHES', rows, totals: { all: sortMoney(revenue.totals) } };
  }
}

const sortMoney = (xs: Money[]): Money[] => [...xs].sort((a, b) => a.currency.localeCompare(b.currency));

function merge(groups: Array<{ currency: string; total: number }>): Money[] {
  const by = new Map<string, number>();
  for (const g of groups) by.set(g.currency, (by.get(g.currency) ?? 0) + Math.round(g.total * 100));
  return [...by.entries()].map(([currency, cents]) => ({ currency, total: cents / 100 }));
}
