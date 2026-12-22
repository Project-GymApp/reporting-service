export interface Paging {
  readonly limit?: number;
  readonly cursor?: string;
  readonly maxRows: number;
}
