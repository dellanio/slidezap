/* How the phones of the audience show a presentation. Only its owner reads or writes it. */
import type { DeckPhoneResponse } from '@slidezap/protocol';
import { deckPhoneSchema } from '@slidezap/protocol/schemas';
import { pathId, requireActive } from './account.js';
import { readJson } from './body.js';
import { json } from './respond.js';
import type { Handler } from './router.js';

export const getPhone: Handler = async (context) => {
  const { user, db } = await requireActive(context);
  return json<DeckPhoneResponse>(await db.decks.phone(user.uid, pathId(context)));
};

export const putPhone: Handler = async (context) => {
  const { user, db } = await requireActive(context);
  const deckId = pathId(context);
  const input = await readJson(context.request, deckPhoneSchema);
  return json<DeckPhoneResponse>(await db.decks.putPhone(user.uid, deckId, input, Date.now()));
};
