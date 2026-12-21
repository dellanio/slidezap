import { createDb } from '../db/index.js';
import type { Env } from '../env.js';
import type { SummarySink } from './summary.js';

/** Keeps the summary in the database and frees the account to open its next room. */
export function createSummarySink(env: Env): SummarySink {
  return {
    async save({ roomId, ownerUid, summary, endedAt, linksUntil }) {
      await createDb(env).rooms.end(ownerUid, roomId, { summary, endedAt, linksUntil }, Date.now());
    },
  };
}
