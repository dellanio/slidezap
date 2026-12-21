/* "My presentations": list, create, open, change and delete. */
import type { DeckDetailResponse, DeckListResponse, DeckResponse } from '@slidezap/protocol';
import { deckCreateSchema, deckPatchSchema } from '@slidezap/protocol/schemas';
import type { Env } from '../env.js';
import { randomId } from '../lib/ids.js';
import { settleRoom } from '../room/settle.js';
import { noContent, pathId, requireActive } from './account.js';
import { readJson } from './body.js';
import { HttpError, json } from './respond.js';
import type { Handler } from './router.js';

export const deckImagesStub = (env: Env, deckId: string) =>
  env.DECK.get(env.DECK.idFromName(deckId));

export const listDecks: Handler = async (context) => {
  const { user, db } = await requireActive(context);
  return json<DeckListResponse>({ decks: await db.decks.list(user.uid) });
};

export const createDeck: Handler = async (context) => {
  const { user, db } = await requireActive(context);
  const input = await readJson(context.request, deckCreateSchema);
  if (!(await db.config.get()).uploadsOpen) {
    throw new HttpError('unavailable', 'uploads are closed');
  }
  const deck = await db.decks.create(user.uid, randomId(), input, Date.now());
  return json<DeckResponse>({ deck }, 201);
};

export const getDeck: Handler = async (context) => {
  const { user, db } = await requireActive(context);
  return json<DeckDetailResponse>(await db.decks.detail(user.uid, pathId(context)));
};

export const patchDeck: Handler = async (context) => {
  const { user, db } = await requireActive(context);
  const deckId = pathId(context);
  const patch = await readJson(context.request, deckPatchSchema);
  const deck = await db.decks.patch(user.uid, deckId, patch, Date.now());
  return json<DeckResponse>({ deck });
};

export const deleteDeck: Handler = async (context) => {
  const { user, account, db } = await requireActive(context);
  const deckId = pathId(context);
  if (account.liveRoomId) await settleRoom(context.env, db, user.uid, account.liveRoomId);
  await db.decks.remove(user.uid, deckId);
  await deckImagesStub(context.env, deckId).destroy();
  return noContent();
};
