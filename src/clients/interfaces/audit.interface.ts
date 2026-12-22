export interface Activity {
  id: string;
  action: string;
  actorType: 'STAFF' | 'SYSTEM' | 'CLIENT' | 'VIRTUE';
  staffId: string | null;
  description: string;
  occurredAt: string;
}
