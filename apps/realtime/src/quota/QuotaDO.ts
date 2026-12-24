import { FREE_TIER } from '@slidezap/protocol';
import { hasImageBucket, type Env } from '../env.js';
import { schemaVersion, SqliteObject, type Migrations } from '../lib/migrate.js';

const MIGRATIONS: Migrations = [
  [
    'CREATE TABLE days (day TEXT PRIMARY KEY, worker INTEGER DEFAULT 0, do_requests INTEGER DEFAULT 0, rows_written INTEGER DEFAULT 0)',
    'CREATE TABLE storage (deck_id TEXT PRIMARY KEY, bytes INTEGER)',
  ],
  // When each account of the last hour was opened, and nothing about whose it is.
  ['CREATE TABLE signups (at INTEGER, told INTEGER DEFAULT 0)'],
];

const HOUR_MS = 60 * 60 * 1000;
const KEEP_DAYS_MS = 30 * 24 * HOUR_MS;
/** Accounts opened within an hour from which whoever runs the site is told. */
const MANY_SIGNUPS = 8;

/** What was spent since the last report. `doRequests` may be a fraction: messages count 1/20. */
export interface Usage {
  worker: number;
  doRequests: number;
  rowsWritten: number;
}

export interface QuotaStatus {
  /** A daily ceiling is nearly reached: no new rooms until the next UTC day. */
  roomsFull: boolean;
  /** The storage of the account is nearly full: nothing new is uploaded. */
  storageFull: boolean;
}

/** The free plan counts in UTC days, which turn at 21:00 in Brasília. */
export const utcDay = (now: number) => new Date(now).toISOString().slice(0, 10);

const reached = (value: number, ceiling: number) =>
  value * 100 >= ceiling * FREE_TIER.stopAtPercent;

/** Estimated usage of the free tiers. A single instance, named "global". No personal data. */
export class QuotaDO extends SqliteObject {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env, MIGRATIONS);
  }

  async add({ worker, doRequests, rowsWritten }: Usage, now = Date.now()): Promise<void> {
    this.ensureSchema();
    const { sql } = this.ctx.storage;
    sql.exec(
      `INSERT INTO days (day, worker, do_requests, rows_written) VALUES (?, ?, ?, ?)
       ON CONFLICT (day) DO UPDATE SET worker = worker + excluded.worker,
         do_requests = do_requests + excluded.do_requests,
         rows_written = rows_written + excluded.rows_written`,
      utcDay(now),
      worker,
      doRequests,
      rowsWritten,
    );
    sql.exec('DELETE FROM days WHERE day < ?', utcDay(now - KEEP_DAYS_MS));
  }

  /** The size of a finished deck. */
  async setDeck(deckId: string, bytes: number): Promise<void> {
    this.ensureSchema();
    this.ctx.storage.sql.exec(
      'INSERT OR REPLACE INTO storage (deck_id, bytes) VALUES (?, ?)',
      deckId,
      bytes,
    );
  }

  /** A deck still being uploaded. Reports may arrive out of order, so the size only grows. */
  async growDeck(deckId: string, bytes: number): Promise<void> {
    this.ensureSchema();
    this.ctx.storage.sql.exec(
      `INSERT INTO storage (deck_id, bytes) VALUES (?, ?)
       ON CONFLICT (deck_id) DO UPDATE SET bytes = MAX(bytes, excluded.bytes)`,
      deckId,
      bytes,
    );
  }

  async removeDeck(deckId: string): Promise<void> {
    if (schemaVersion(this.ctx.storage.sql) === 0) return;
    this.ctx.storage.sql.exec('DELETE FROM storage WHERE deck_id = ?', deckId);
  }

  /**
   * Counts an account just opened. Answers how many the last hour had when it is time to tell whoever
   * runs the site: at most once an hour.
   */
  async addSignup(now = Date.now()): Promise<number | null> {
    this.ensureSchema();
    const { sql } = this.ctx.storage;
    sql.exec('DELETE FROM signups WHERE at <= ?', now - HOUR_MS);
    sql.exec('INSERT INTO signups (at) VALUES (?)', now);
    const { total, told } = sql
      .exec<{ total: number; told: number }>(
        'SELECT COUNT(*) AS total, MAX(told) AS told FROM signups',
      )
      .one();
    if (total < MANY_SIGNUPS || told) return null;
    sql.exec('UPDATE signups SET told = 1 WHERE at = ?', now);
    return total;
  }

  async status(now = Date.now()): Promise<QuotaStatus> {
    if (schemaVersion(this.ctx.storage.sql) === 0) return { roomsFull: false, storageFull: false };
    const { sql } = this.ctx.storage;
    const day = sql
      .exec<{ worker: number; do_requests: number; rows_written: number }>(
        'SELECT worker, do_requests, rows_written FROM days WHERE day = ?',
        utcDay(now),
      )
      .toArray()[0];
    const { total } = sql
      .exec<{ total: number }>('SELECT COALESCE(SUM(bytes), 0) AS total FROM storage')
      .one();
    return {
      roomsFull:
        !!day &&
        (reached(day.worker, FREE_TIER.workerRequestsPerDay) ||
          reached(day.do_requests, FREE_TIER.doRequestsPerDay) ||
          reached(day.rows_written, FREE_TIER.rowsWrittenPerDay)),
      storageFull: reached(
        total,
        hasImageBucket(this.env) ? FREE_TIER.bucketBytes : FREE_TIER.storageBytes,
      ),
    };
  }
}
