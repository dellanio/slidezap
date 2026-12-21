import type { Env } from '../env.js';
import { SqliteObject, type Migrations } from '../lib/migrate.js';

/** Times are epoch milliseconds; `bucket` is time in 10 s windows. */
const MIGRATIONS: Migrations = [
  [
    'CREATE TABLE room (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT, seq INTEGER)',
    'CREATE TABLE deck (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT)',
    'CREATE TABLE tokens (hash TEXT PRIMARY KEY, role TEXT, created_at INTEGER, revoked INTEGER DEFAULT 0)',
    'CREATE TABLE pairing (kind TEXT PRIMARY KEY, secret_hash TEXT, expires_at INTEGER, errors INTEGER DEFAULT 0)',
    'CREATE TABLE participants (pid TEXT PRIMARY KEY, first_at INTEGER, last_at INTEGER)',
    'CREATE TABLE polls (id INTEGER PRIMARY KEY, slide INTEGER, opened_at INTEGER, closed_at INTEGER)',
    'CREATE TABLE votes (poll_id INTEGER, pid TEXT, choice TEXT, PRIMARY KEY (poll_id, pid))',
    'CREATE TABLE reactions (bucket INTEGER, slide INTEGER, kind TEXT, count INTEGER, PRIMARY KEY (bucket, slide, kind))',
    'CREATE TABLE clicks (link_id TEXT, pid TEXT, PRIMARY KEY (link_id, pid))',
    'CREATE TABLE presence (bucket INTEGER PRIMARY KEY, connected INTEGER)',
    'CREATE TABLE timers (kind TEXT PRIMARY KEY, due_at INTEGER)',
  ],
];

/** One live talk and its links page. Addressed by room code. */
export class RoomDO extends SqliteObject {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env, MIGRATIONS);
  }
}
