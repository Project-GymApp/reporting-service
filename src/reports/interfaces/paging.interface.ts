/** `limit` for a screen page; `undefined` for every row (exports). */
export interface Paging {
  readonly limit?: number;
  readonly cursor?: string;
  readonly maxRows: number;
}
