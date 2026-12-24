/* `users/{uid}`: the situation of an account and what it has used of its limits. */
import { isDisposable } from '../auth/disposable.js';
import { HttpError } from '../http/respond.js';
import type { Firestore, StoredDoc } from './client.js';
import type { configStore } from './config.js';
import { canUse, invitePath, markUsed } from './invites.js';
import { millis } from './values.js';

const DAY = 24 * 60 * 60 * 1000;

export interface Account {
  status: 'active' | 'blocked' | 'deleting';
  lastSeenAt: number;
  deckCount: number;
  roomsDay: { day: string; count: number };
  liveRoomId: string | null;
  rev: number;
}

/** `opened` when this very visit created the account. */
export type Visit = Account & { opened?: true };

export const userPath = (uid: string) => `users/${uid}`;

const brasilia = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** The day the room limit is counted on, as `YYYY-MM-DD`. */
export function brasiliaDay(now: number): string {
  return brasilia.format(now);
}

export function roomsToday(account: Account, now: number): number {
  return account.roomsDay.day === brasiliaDay(now) ? account.roomsDay.count : 0;
}

export function toAccount(doc: StoredDoc): Account {
  const { status, lastSeenAt, deckCount, roomsDay, liveRoomId, rev } = doc.data;
  return {
    // Anything unrecognised counts as blocked, never as active.
    status: status === 'active' || status === 'deleting' ? status : 'blocked',
    lastSeenAt: millis(lastSeenAt) ?? 0,
    deckCount: Number(deckCount ?? 0),
    roomsDay: (roomsDay as Account['roomsDay'] | undefined) ?? { day: '', count: 0 },
    liveRoomId: typeof liveRoomId === 'string' ? liveRoomId : null,
    rev: Number(rev ?? 0),
  };
}

/** The account that may act, or the reason it may not. */
export function assertActive(account: Account | null): Account {
  if (!account) throw new HttpError('waitlist');
  if (account.status === 'deleting') throw new HttpError('account_deleting');
  if (account.status === 'blocked') throw new HttpError('blocked');
  return account;
}

export function userStore(db: Firestore, config: ReturnType<typeof configStore>) {
  async function get(uid: string): Promise<Account | null> {
    const [doc] = await db.get([userPath(uid)]);
    return doc ? toAccount(doc) : null;
  }

  return {
    get,

    /**
     * The first step of deleting an account, after which it may only finish being deleted.
     * False when there is no account.
     */
    markDeleting(uid: string): Promise<boolean> {
      return db.transaction(async (tx) => {
        const [doc] = await tx.get(userPath(uid));
        if (!doc) return false;
        const account = toAccount(doc);
        if (account.status !== 'deleting') {
          tx.update(userPath(uid), {
            status: 'deleting',
            blocked: account.status === 'blocked',
            rev: account.rev + 1,
          });
        }
        return true;
      });
    },

    /**
     * The last step. A blocked account leaves its block behind and nothing else, so deleting
     * it is not a way out of the block.
     */
    finishDeletion(uid: string): Promise<void> {
      return db.transaction(async (tx) => {
        const [doc] = await tx.get(userPath(uid));
        if (!doc) return;
        const account = toAccount(doc);
        if (account.status !== 'deleting') return;
        if (doc.data['blocked'] === true) {
          tx.set(userPath(uid), { status: 'blocked', rev: account.rev + 1 });
        } else {
          tx.delete(userPath(uid));
        }
      });
    },

    /**
     * A visit to the panel. The first one creates the account when there is an invite or sign-up
     * is open, and marks the invite in the same step. Otherwise nothing at all is written, and the
     * answer is why: `refused` for a throwaway address, which only an invite lets in, and `check`
     * when only the sign-up check is missing, which `checked` waives.
     */
    async visit(
      uid: string,
      email: string | null,
      now: number,
      checked: boolean,
    ): Promise<Visit | 'waitlist' | 'refused' | 'check'> {
      const existing = await get(uid);
      if (existing) {
        if (existing.status !== 'active' || now - existing.lastSeenAt < DAY) return existing;
        return db.transaction(async (tx) => {
          const [doc] = await tx.get(userPath(uid));
          if (!doc) return 'waitlist';
          const account = toAccount(doc);
          if (now - account.lastSeenAt < DAY) return account;
          const rev = account.rev + 1;
          tx.update(userPath(uid), { lastSeenAt: new Date(now), rev });
          return { ...account, lastSeenAt: now, rev };
        });
      }

      const open = (await config.get()).signupMode === 'open';
      const path = email ? await invitePath(email) : null;
      if (!path && !open) return 'waitlist';

      return db.transaction(async (tx) => {
        const [doc, invite = null] = await tx.get(userPath(uid), ...(path ? [path] : []));
        if (doc) return toAccount(doc);
        const invited = canUse(invite, uid);
        if (!open && !invited) return 'waitlist';
        if (!invited && email && isDisposable(email)) return 'refused';
        if (!checked) return 'check';

        const account: Account = {
          status: 'active',
          lastSeenAt: now,
          deckCount: 0,
          roomsDay: { day: brasiliaDay(now), count: 0 },
          liveRoomId: null,
          rev: 1,
        };
        tx.create(userPath(uid), {
          ...account,
          createdAt: new Date(now),
          lastSeenAt: new Date(now),
        });
        if (path && invited) markUsed(tx, path, uid, now);
        return { ...account, opened: true };
      });
    },
  };
}
