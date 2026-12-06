/** What Membership & Billing answers. */
export interface Expiring {
  membershipId: string;
  clientId: string;
  endsAt: string;
}
export interface PaymentRow {
  paymentId: string;
  clientId: string;
  amount: number;
  currency: string;
  paidAt: string;
  paymentMethodName: string;
  branchId: string | null;
  receivedByStaffId: string;
  receiptNumber: number;
}
export interface Money {
  currency: string;
  total: number;
}
export interface Revenue {
  totals: Money[];
  groups: Array<{ key: string | null; currency: string; total: number }>;
}
export interface Enrollments {
  count: number;
  items: Array<{ enrollmentId: string; clientId: string; branchId: string; enrolledAt: string }>;
  nextCursor: string | null;
}
export interface Movement {
  planName: string;
  enrollments: number;
  renewals: number;
  ended: number;
  expired: number;
}
export interface ActiveMembership {
  clientId: string;
  membershipId: string;
  planName: string;
  endsAt: string;
}
