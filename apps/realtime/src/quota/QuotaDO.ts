import type { Env } from '../env.js';
import { SqliteObject, type Migrations } from '../lib/migrate.js';

const MIGRATIONS: Migrations = [
  [
    'CREATE TABLE days (day TEXT PRIMARY KEY, worker INTEGER DEFAULT 0, do_requests INTEGER DEFAULT 0, rows_written INTEGER DEFAULT 0)',
    'CREATE TABLE storage (deck_id TEXT PRIMARY KEY, bytes INTEGER)',
  ],
];

/** Estimated usage of the free tiers. A single instance, named "global". No personal data. */
export class QuotaDO extends SqliteObject {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env, MIGRATIONS);
  }
}
