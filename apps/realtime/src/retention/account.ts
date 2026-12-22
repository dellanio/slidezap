import type { Db } from '../db/index.js';
import { purgePath } from '../db/retention.js';
import type { Env } from '../env.js';
import { quotaStub } from '../quota/client.js';
import { roomStub } from '../room/open.js';
import type { Budget } from './budget.js';
import { deckImagesStub } from './decks.js';

const PAGE = 25;

/**
 * Removes everything an account owns, live rooms first, and the account itself last. False when
 * it did not fit in the budget: calling again carries on where it stopped, and repeating a
 * finished deletion does nothing.
 */
export async function eraseAccount(
  env: Env,
  db: Db,
  uid: string,
  budget: Budget,
): Promise<boolean> {
  if (!(await db.users.markDeleting(uid))) return true;
  const { retention } = db;

  /** Takes pages of one kind of thing until none is left. */
  async function drain<T>(
    find: (limit: number) => Promise<T[]>,
    erase: (page: T[]) => Promise<void>,
  ): Promise<boolean> {
    for (;;) {
      // Finding and deleting, plus the step that closes the deletion.
      if (!budget.fits(6)) return false;
      const limit = Math.min(PAGE, budget.itemsLeft);
      const page = await find(limit);
      if (page.length) {
        await erase(page);
        budget.spend(page.length);
      }
      if (page.length < limit) return true;
    }
  }

  const eraseImages = async (deckId: string) => {
    await deckImagesStub(env, deckId).retire();
    await quotaStub(env).removeDeck(deckId);
  };

  const done =
    (await drain(
      (limit) => retention.roomsOf(uid, limit),
      async (rooms) => {
        // The live room and its links page go before the record that leads to them.
        for (const { id, code } of rooms) await roomStub(env, code).destroy(id);
        await retention.deleteRooms(rooms.map((room) => room.id));
      },
    )) &&
    (await drain(
      (limit) => retention.decksOf(uid, limit),
      async (deckIds) => {
        for (const deckId of deckIds) await eraseImages(deckId);
        await retention.deleteDecks(deckIds);
      },
    )) &&
    // Images still owed by presentations deleted before the account.
    (await drain(
      (limit) => retention.purgesOf(uid, limit),
      async (deckIds) => {
        for (const deckId of deckIds) await eraseImages(deckId);
        await retention.remove(deckIds.map(purgePath));
      },
    )) &&
    (await drain(
      (limit) => retention.reportsAbout(uid, limit),
      (ids) => retention.remove(ids.map((id) => `abuseReports/${id}`)),
    )) &&
    (await drain(
      (limit) => retention.invitesOf(uid, limit),
      (ids) => retention.remove(ids.map((id) => `invites/${id}`)),
    ));

  if (done) await db.users.finishDeletion(uid);
  return done;
}
