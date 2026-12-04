import { ApiError } from '../common/error.filter';
import type { Session } from './session.guard';

/**
 * Clarification Q1, research R-505: every figure needs the permission that shows
 * the same data where it comes from - all of them, when it combines several.
 * The service tokens Reporting calls its sources with carry no staff
 * permission, so this table, here, is the only place the rule is enforced.
 */
export const FIGURES = {
  activeClients: ['clients.read'],
  endingSoon: ['memberships.read', 'clients.read'],
  revenue: ['payments.read'],
  newEnrollments: ['memberships.read'],
  recentActivity: ['activity.read'],
  paymentsReport: ['payments.read', 'clients.read'],
  membershipsReport: ['memberships.read'],
  membershipsReportNames: ['memberships.read', 'clients.read'],
  clientsReport: ['clients.read', 'memberships.read'],
  branchesReport: ['branches.read', 'clients.read', 'memberships.read', 'payments.read'],
} as const satisfies Record<string, readonly string[]>;

export type Figure = keyof typeof FIGURES;

export function can(session: Session, figure: Figure): boolean {
  return FIGURES[figure].every((code) => session.perms.includes(code));
}

/** `403` unless the session may see `figure`. */
export function assertMay(session: Session, figure: Figure): void {
  if (!can(session, figure)) throw ApiError.forbidden();
}

/** The figure a report (and its export) needs. */
export const REPORT_FIGURE = {
  PAYMENTS: 'paymentsReport',
  MEMBERSHIPS: 'membershipsReport',
  CLIENTS: 'clientsReport',
  BRANCHES: 'branchesReport',
} as const satisfies Record<string, Figure>;

export type ReportKind = keyof typeof REPORT_FIGURE;
