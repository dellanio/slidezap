import { createDb } from '../db/index.js';
import type { Env } from '../env.js';
import type { SummarySink } from './summary.js';

/** Keeps the summary and the report in the database and frees the account to open its next room. */
export function createSummarySink(env: Env): SummarySink {
  return {
    async save({ roomId, ownerUid, code: _code, ...outcome }) {
      await createDb(env).rooms.end(ownerUid, roomId, outcome, Date.now());
    },
  };
}
