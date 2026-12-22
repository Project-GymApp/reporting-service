import { ApiError } from './errors/api-error';
import type { Figure } from './interfaces/figure.interface';
import type { Session } from './interfaces/session.interface';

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

export function can(session: Session, figure: Figure): boolean {
  return FIGURES[figure].every((code) => session.perms.includes(code));
}

export function assertMay(session: Session, figure: Figure): void {
  if (!can(session, figure)) throw ApiError.forbidden();
}

export const REPORT_FIGURE = {
  PAYMENTS: 'paymentsReport',
  MEMBERSHIPS: 'membershipsReport',
  CLIENTS: 'clientsReport',
  BRANCHES: 'branchesReport',
} as const satisfies Record<string, Figure>;
