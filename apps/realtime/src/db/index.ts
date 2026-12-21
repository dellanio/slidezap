/* The database, by subject. No route builds a request by hand. */
import type { Env } from '../env.js';
import { Firestore } from './client.js';
import { configStore } from './config.js';
import { deckStore } from './decks.js';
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
  };
}

export type Db = ReturnType<typeof createDb>;
