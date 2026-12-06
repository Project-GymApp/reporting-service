import type { REPORT_FIGURE } from '../permissions';

/** One of the four basic reports. */
export type ReportKind = keyof typeof REPORT_FIGURE;
