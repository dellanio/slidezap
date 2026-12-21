/* The database, by subject. No route builds a request by hand. */
import type { Env } from '../env.js';
import { Firestore } from './client.js';
import { configStore } from './config.js';
import { deckStore } from './decks.js';
import { reportStore } from './reports.js';
import { retentionStore } from './retention.js';
import { roomStore } from './rooms.js';
import { userStore } from './users.js';

export function createDb(env: Env) {
  const db = new Firestore(env);
  const config = configStore(db, env);
  return {
    config,
    users: userStore(db, config),
    decks: deckStore(db),
    rooms: roomStore(db),
    reports: reportStore(db),
    retention: retentionStore(db),
    /** Calls sent to the database so far, for work that has to fit in one invocation. */
    requests: () => db.requests,
  };
}

export type Db = ReturnType<typeof createDb>;
