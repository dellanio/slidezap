import type { DeleteAccountResponse } from '@slidezap/protocol';
import { deleteAccountSchema } from '@slidezap/protocol/schemas';
import { createDb } from '../db/index.js';
import { eraseAccount } from '../retention/account.js';
import { Budget } from '../retention/budget.js';
import { requireUser } from './account.js';
import { readJson } from './body.js';
import { json } from './respond.js';
import type { Handler } from './router.js';

/** What fits in one request; the panel calls again while `done` is false. */
const LIMITS = { items: 60, requests: 40 };

/**
 * `DELETE /api/me`: open to any signed-in account, blocked or half deleted included. The panel
 * removes the sign-in itself from Firebase Authentication once this says it is done.
 */
export const deleteMe: Handler = async (context) => {
  const user = await requireUser(context);
  await readJson(context.request, deleteAccountSchema);
  const db = createDb(context.env);
  const budget = new Budget(LIMITS, db.requests);
  const done = await eraseAccount(context.env, db, user.uid, budget);
  return json<DeleteAccountResponse>({ done });
};
