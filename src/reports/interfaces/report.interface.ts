import type { ReportKind } from '../../common/interfaces/report-kind.interface';

/** One report: its rows, and whatever else the screen and the file show. */
export interface Report {
  report: ReportKind;
  rows: Array<Record<string, unknown>>;
  nextCursor?: string | null;
  namesAvailable?: boolean;
  [extra: string]: unknown;
}
