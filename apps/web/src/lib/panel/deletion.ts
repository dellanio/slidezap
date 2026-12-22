/**
 * Deleting an account, without the screen: the server is asked until nothing is left, then the
 * sign-in goes. A mark kept in the browser lets an interrupted deletion carry on, and keeps the
 * panel from visiting `/api/me` again, which could create the account anew.
 */
import { ApiError, type Api } from '../api/client.ts';
import { UPLOADS_KEY } from './resume.ts';

const MARK_KEY = 'slidezap.deleting';

/** A request takes some dozens of items: far more than the largest account ever needs. */
export const MAX_CALLS = 200;
/** Failures in a row before giving up. */
export const MAX_FAILURES = 3;
const RETRY_MS = 2000;

/** Under the five minutes after which Firebase asks to sign in again before deleting a user. */
const RECENT_MS = 4 * 60 * 1000;

export const needsRecentSignIn = (signedInAt: number, now: number) => now - signedInAt > RECENT_MS;

/** The server was asked as often as is reasonable and there is still something left. */
export class Unfinished extends Error {}

export interface EraseOptions {
  /** After every answer: from then on the account is marked as being deleted. */
  onAnswer?: (calls: number) => void;
  wait?: (ms: number) => Promise<void>;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const passing = (error: unknown) =>
  error instanceof ApiError && ['unavailable', 'internal', 'rate_limited'].includes(error.code);

export async function eraseData(
  api: Pick<Api, 'deleteAccount'>,
  { onAnswer, wait = sleep }: EraseOptions = {},
): Promise<void> {
  let failures = 0;
  for (let calls = 1; calls <= MAX_CALLS; calls++) {
    try {
      const { done } = await api.deleteAccount();
      failures = 0;
      onAnswer?.(calls);
      if (done) return;
    } catch (error) {
      if (!passing(error) || ++failures >= MAX_FAILURES) throw error;
      await wait(failures * RETRY_MS);
    }
  }
  throw new Unfinished('the account still has data');
}

/** `signInAgain`: Firebase wants a fresh proof before it removes the sign-in. */
export async function removeSignIn(
  remove: () => Promise<void>,
): Promise<'removed' | 'signInAgain'> {
  try {
    await remove();
    return 'removed';
  } catch (error) {
    if ((error as { code?: unknown } | null)?.code === 'auth/requires-recent-login') {
      return 'signInAgain';
    }
    throw error;
  }
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Whether a deletion of this account was left halfway in this browser. */
export function deletionPending(uid: string, store: () => Store = () => localStorage): boolean {
  try {
    return store().getItem(MARK_KEY) === uid;
  } catch {
    return false;
  }
}

export function markDeletion(uid: string, store: () => Store = () => localStorage): void {
  try {
    store().setItem(MARK_KEY, uid);
  } catch {
    // Without storage the server still answers that the account is being deleted.
  }
}

/** What the panel kept in this browser. The chosen language is not about the account. */
export function clearPanelStorage(
  local: () => Store = () => localStorage,
  session: () => Pick<Storage, 'clear'> = () => sessionStorage,
): void {
  try {
    local().removeItem(UPLOADS_KEY);
    local().removeItem(MARK_KEY);
    session().clear();
  } catch {
    // Nothing was kept.
  }
}
