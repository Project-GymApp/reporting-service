/** What People answers. */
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
export interface Names {
  clients: Map<string, string>;
  staff: Map<string, string>;
}
