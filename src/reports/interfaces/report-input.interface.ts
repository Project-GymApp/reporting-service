import type { Period } from '../../periods/interfaces/period.interface';

/** What a report is built from: the filters, and the period already resolved. */
export interface ReportInput {
  readonly tenantId: string;
  readonly period: Period | null;
  readonly branchId?: string;
  readonly status?: 'ACTIVE' | 'INACTIVE';
  readonly mainBranchId?: string;
}
