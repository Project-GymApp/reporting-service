import { Injectable } from '@nestjs/common';
import type { ActiveMembership, Enrollments, Expiring, Movement, PaymentRow, Revenue } from './interfaces/billing.interface';
import type { Page } from './interfaces/page.interface';
import { qs } from './query-string';
import { SourceReader } from './source-reader.service';

const SUMMARY_BATCH = 500;

/** Membership & Billing's memberships, payments, revenue and enrollments. */
@Injectable()
export class BillingClient {
  constructor(private readonly reader: SourceReader) {}

  /** C15. */
  expiring(tenantId: string, q: { from: string; to: string; branchId?: string; cursor?: string; limit?: number }, timeoutMs: number): Promise<Page<Expiring>> {
    return this.reader.read('billing', `/internal/v1/memberships/expiring${qs(q)}`, tenantId, timeoutMs);
  }

  /** C16 payments, with branch of sale and staff (009 amendment). */
  payments(tenantId: string, q: { from: string; to: string; branchId?: string; cursor?: string; limit?: number }, timeoutMs: number): Promise<Page<PaymentRow>> {
    return this.reader.read('billing', `/internal/v1/payments${qs(q)}`, tenantId, timeoutMs);
  }

  /** C16 revenue, per currency; `branch` is the branch of sale (Clarification Q3). */
  revenue(tenantId: string, q: { from: string; to: string; branchId?: string; groupBy: 'method' | 'branch' | 'none' }, timeoutMs: number): Promise<Revenue> {
    return this.reader.read('billing', `/internal/v1/revenue/summary${qs({ ...q, perCurrency: true })}`, tenantId, timeoutMs);
  }

  /** C24. */
  enrollments(tenantId: string, q: { from: string; to: string; branchId?: string; cursor?: string; limit?: number }, timeoutMs: number): Promise<Enrollments> {
    return this.reader.read('billing', `/internal/v1/enrollments${qs(q)}`, tenantId, timeoutMs);
  }

  /** C25. */
  movements(tenantId: string, q: { from: string; to: string; branchId?: string }, timeoutMs: number): Promise<{ groups: Movement[] }> {
    return this.reader.read('billing', `/internal/v1/memberships/movements${qs({ ...q, groupBy: 'plan' })}`, tenantId, timeoutMs);
  }

  /** C26, batched by 500. */
  async activeMemberships(tenantId: string, clientIds: string[], timeoutMs: number): Promise<Map<string, ActiveMembership>> {
    const out = new Map<string, ActiveMembership>();
    for (let i = 0; i < clientIds.length; i += SUMMARY_BATCH) {
      const r = await this.reader.read<{ items: ActiveMembership[] }>('billing', '/internal/v1/clients/active-memberships', tenantId, timeoutMs, {
        body: { clientIds: clientIds.slice(i, i + SUMMARY_BATCH) },
      });
      for (const m of r.items) out.set(m.clientId, m);
    }
    return out;
  }
}
