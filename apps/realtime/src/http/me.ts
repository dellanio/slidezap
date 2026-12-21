import { LIMITS, type MeResponse } from '@slidezap/protocol';
import { createDb } from '../db/index.js';
import { roomsToday } from '../db/users.js';
import { settleRoom } from '../room/settle.js';
import { requireUser } from './account.js';
import { HttpError, json } from './respond.js';
import type { Handler } from './router.js';

/** `GET /api/me`: the situation of the account, creating it on a first visit that may. */
export const getMe: Handler = async (context) => {
  const user = await requireUser(context);
  const db = createDb(context.env);
  const now = Date.now();
  let account = await db.users.visit(user.uid, user.email, now);
  if (account?.status === 'deleting') throw new HttpError('account_deleting');

  if (account?.status === 'active' && account.liveRoomId) {
    try {
      await settleRoom(context.env, db, user.uid, account.liveRoomId);
      account = await db.users.get(user.uid);
    } catch {
      // Only a tidy-up: the answer below is still true as far as the database knows.
    }
  }

  return json<MeResponse>({
    status: account?.status ?? 'waitlist',
    emailVerified: user.emailVerified,
    limits: {
      decks: LIMITS.decksPerAccount,
      deckBytes: LIMITS.deckBytes,
      roomsPerDay: LIMITS.roomsPerDay,
      audience: LIMITS.audiencePerRoom,
    },
    usage: {
      decks: account?.deckCount ?? 0,
      roomsToday: account ? roomsToday(account, now) : 0,
      liveRoomId: account?.liveRoomId ?? null,
    },
  });
};
