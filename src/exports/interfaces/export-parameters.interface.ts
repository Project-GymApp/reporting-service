import type { Period } from '../../periods/interfaces/period.interface';

/** What an export was asked for, fixed when it was requested. */
export interface ExportParameters {
  filters: { branchId?: string; status?: 'ACTIVE' | 'INACTIVE'; mainBranchId?: string };
  period: Period | null;
  withNames: boolean;
}
