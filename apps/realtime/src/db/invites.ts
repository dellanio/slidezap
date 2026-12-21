/* `invites/{emailHash}`. The address itself is never stored. */
import { sha256Hex } from '../lib/crypto.js';
import type { StoredDoc, Transaction } from './client.js';

export async function invitePath(email: string): Promise<string> {
  return `invites/${await sha256Hex(email.trim().toLowerCase())}`;
}

/** An invite opens one account. The same account may come back to it. */
export function canUse(invite: StoredDoc | null, uid: string): boolean {
  if (!invite) return false;
  const usedBy = invite.data['usedBy'];
  return usedBy === null || usedBy === undefined || usedBy === uid;
}

export function markUsed(tx: Transaction, path: string, uid: string, now: number): void {
  tx.update(path, { usedBy: uid, usedAt: new Date(now) });
}
