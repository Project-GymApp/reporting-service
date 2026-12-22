import type { Period } from '../../periods/interfaces/period.interface';

export interface ReportInput {
  readonly tenantId: string;
  readonly period: Period | null;
  readonly branchId?: string;
  readonly status?: 'ACTIVE' | 'INACTIVE';
  readonly mainBranchId?: string;
}
