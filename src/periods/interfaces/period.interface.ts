/**
 * A period as staff say it - dates, both inclusive, in the gym's timezone - and
 * as the sources take it: instants, `from` inclusive, `to` exclusive (research
 * R-507). Default: the current month. Computed once; an export keeps the
 * result, so it never needs the timezone again.
 */
export interface Period {
  readonly from: string; // YYYY-MM-DD
  readonly to: string; // YYYY-MM-DD, inclusive
  readonly timezone: string;
  readonly fromInstant: string;
  readonly toInstant: string; // exclusive
}
