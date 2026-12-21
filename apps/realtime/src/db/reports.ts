/* `abuseReports/{id}`: what the public says about a talk. Nothing about who said it. */
import type { FlagReason } from '@slidezap/protocol';
import type { Firestore } from './client.js';

export interface NewReport {
  roomId: string;
  code: string;
  ownerUid: string;
  reason: FlagReason;
  details: string;
}

export function reportStore(db: Firestore) {
  return {
    create(id: string, report: NewReport, now: number): Promise<void> {
      const data = { ...report, status: 'open', createdAt: new Date(now) };
      return db.commit([{ kind: 'set', path: `abuseReports/${id}`, data, isNew: true }]);
    },
  };
}
