/** What Organization answers. */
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
