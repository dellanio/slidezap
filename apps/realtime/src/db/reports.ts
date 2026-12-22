/* `abuseReports/{id}`: what the public says about a talk. Nothing about who said it. */
import type { FlagReason } from '@slidezap/protocol';
import type { Firestore } from './client.js';
import { toAccount, userPath } from './users.js';

export interface NewReport {
  roomId: string;
  code: string;
  ownerUid: string;
  reason: FlagReason;
  details: string;
}

export function reportStore(db: Firestore) {
  return {
    /**
     * Records nothing about an account that is gone or being deleted. Read and written in one
     * step, so that a deletion under way cannot leave a report behind.
     */
    create(id: string, report: NewReport, now: number): Promise<void> {
      return db.transaction(async (tx) => {
        const [user] = await tx.get(userPath(report.ownerUid));
        if (!user || toAccount(user).status === 'deleting') return;
        const data = { ...report, status: 'open', createdAt: new Date(now) };
        tx.create(`abuseReports/${id}`, data);
      });
    },
  };
}
