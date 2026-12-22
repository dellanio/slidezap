/* The images of decks that no longer need them. Each step is safe to repeat. */
import type { Db } from '../db/index.js';
import type { Env } from '../env.js';
import { quotaStub } from '../quota/client.js';

export const deckImagesStub = (env: Env, deckId: string) =>
  env.DECK.get(env.DECK.idFromName(deckId));

/** A deleted deck: its images go and its id takes no more uploads. */
export async function retireDeck(env: Env, db: Db, deckId: string): Promise<void> {
  await deckImagesStub(env, deckId).retire();
  await quotaStub(env).removeDeck(deckId);
  await db.retention.dropPurge(deckId);
}

/** Settles a deletion that was recorded and not carried out. */
export async function settlePurge(env: Env, db: Db, deckId: string): Promise<void> {
  const state = await db.retention.deckState(deckId);
  if (state === null) return retireDeck(env, db, deckId);
  // Sent again since it was purged: what is stored now is wanted.
  if (state === 'purged') {
    await deckImagesStub(env, deckId).destroy();
    await quotaStub(env).removeDeck(deckId);
  }
  await db.retention.dropPurge(deckId);
}
