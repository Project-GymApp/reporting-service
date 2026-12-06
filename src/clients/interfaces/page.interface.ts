/** One page of a paged source. */
export interface Page<T> {
  readonly items: T[];
  readonly nextCursor: string | null;
}
