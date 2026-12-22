/* The quiz of a presentation: only its owner reads or writes it, right answers included. */
import type { DeckQuizResponse } from '@slidezap/protocol';
import { deckQuizSchema } from '@slidezap/protocol/schemas';
import { pathId, requireActive } from './account.js';
import { readJson } from './body.js';
import { json } from './respond.js';
import type { Handler } from './router.js';

export const getQuiz: Handler = async (context) => {
  const { user, db } = await requireActive(context);
  return json<DeckQuizResponse>(await db.decks.quiz(user.uid, pathId(context)));
};

export const putQuiz: Handler = async (context) => {
  const { user, db } = await requireActive(context);
  const deckId = pathId(context);
  const input = await readJson(context.request, deckQuizSchema);
  return json<DeckQuizResponse>(await db.decks.putQuiz(user.uid, deckId, input, Date.now()));
};
