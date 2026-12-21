import type { Env } from '../env.js';
import { SqliteObject, type Migrations } from '../lib/migrate.js';

const MIGRATIONS: Migrations = [
  [
    'CREATE TABLE images (hash TEXT PRIMARY KEY, n INTEGER, size INTEGER, bytes INTEGER, data BLOB)',
    'CREATE UNIQUE INDEX images_slot ON images(n, size)',
  ],
];

/** The slide images of one deck. Addressed by deck id. */
export class DeckDO extends SqliteObject {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env, MIGRATIONS);
  }
}
