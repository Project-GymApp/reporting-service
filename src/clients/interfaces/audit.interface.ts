/** What Audit answers. */
export interface Activity {
  id: string;
  action: string;
  actorType: 'STAFF' | 'SYSTEM';
  staffId: string | null;
  description: string;
  occurredAt: string;
}
