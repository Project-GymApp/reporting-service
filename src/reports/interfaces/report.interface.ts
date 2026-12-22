import type { ReportKind } from '../../common/interfaces/report-kind.interface';

export interface Report {
  report: ReportKind;
  rows: Array<Record<string, unknown>>;
  nextCursor?: string | null;
  namesAvailable?: boolean;
  [extra: string]: unknown;
}
