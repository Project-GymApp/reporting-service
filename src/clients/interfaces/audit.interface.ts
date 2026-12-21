/** What Audit answers. */
export interface Activity {
  id: string;
  action: string;
  /** VIRTUE: someone at Virtue; the event never names who. */
  actorType: 'STAFF' | 'SYSTEM' | 'CLIENT' | 'VIRTUE';
  staffId: string | null;
  description: string;
  occurredAt: string;
}
