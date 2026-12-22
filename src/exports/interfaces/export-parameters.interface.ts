import type { Period } from '../../periods/interfaces/period.interface';

export interface ExportParameters {
  filters: { branchId?: string; status?: 'ACTIVE' | 'INACTIVE'; mainBranchId?: string };
  period: Period | null;
  withNames: boolean;
}
