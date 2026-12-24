import { LIMITS, type MeResponse } from '@slidezap/protocol';
import { joinSchema } from '@slidezap/protocol/schemas';
import type { IdTokenUser } from '../auth/idToken.js';
import { passesSignupCheck, signupSiteKey } from '../auth/signupCheck.js';
import { signupOpened } from '../auth/signupWatch.js';
import { createDb } from '../db/index.js';
import { roomsToday, type Account, type Visit } from '../db/users.js';
import { settleRoom } from '../room/settle.js';
import { requireUser } from './account.js';
import { readJson } from './body.js';
import { HttpError, json } from './respond.js';
import type { Handler, RouteContext } from './router.js';

async function answer(
  { env, ctx }: RouteContext,
  user: IdTokenUser,
  visit: Visit | 'waitlist' | 'refused' | 'check',
  now: number,
): Promise<Response> {
  let account: Account | null = typeof visit === 'string' ? null : visit;
  if (typeof visit !== 'string' && visit.opened) ctx.waitUntil(signupOpened(env));
  if (account?.status === 'deleting') throw new HttpError('account_deleting');

  if (account?.status === 'active' && account.liveRoomId) {
    try {
      const db = createDb(env);
      await settleRoom(env, db, user.uid, account.liveRoomId);
      account = await db.users.get(user.uid);
    } catch {
      // Only a tidy-up: the answer below is still true as far as the database knows.
    }
  }

  return json<MeResponse>({
    status: account?.status ?? (typeof visit === 'string' ? visit : 'waitlist'),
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
}

/**
 * `GET /api/me`: the situation of the account, creating it on a first visit that may. With the
 * sign-up check on, no visit may: `POST /api/me` does it.
 */
export const getMe: Handler = async (context) => {
  const { env } = context;
  const user = await requireUser(context);
  const now = Date.now();
  const visit = await createDb(env).users.visit(user.uid, user.email, now, !signupSiteKey(env));
  return answer(context, user, visit, now);
};

/** `POST /api/me`: opens the account of a person who passed the sign-up check. */
export const postMe: Handler = async (context) => {
  const { request, env } = context;
  const user = await requireUser(context);
  const { token } = await readJson(request, joinSchema);
  const { users } = createDb(env);
  const now = Date.now();

  // First without the token, which would be spent for nothing on who already has an account.
  let visit = await users.visit(user.uid, user.email, now, !signupSiteKey(env));
  if (visit === 'check') {
    if (!(await passesSignupCheck(env, token))) throw new HttpError('check_failed');
    visit = await users.visit(user.uid, user.email, now, true);
  }
  return answer(context, user, visit, now);
};
