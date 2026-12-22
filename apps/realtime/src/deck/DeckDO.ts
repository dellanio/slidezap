import { LIMITS, type ImageSize } from '@slidezap/protocol';
import type { Env } from '../env.js';
import { schemaVersion, SqliteObject, type Migrations } from '../lib/migrate.js';

/*
 * The slot is the key, not the hash: two identical slides (a repeated section cover) share a
 * hash and both must be recorded.
 */
const MIGRATIONS: Migrations = [
  [
    'CREATE TABLE images (n INTEGER, size INTEGER, hash TEXT, bytes INTEGER, data BLOB, PRIMARY KEY (n, size))',
    'CREATE INDEX images_hash ON images(hash)',
  ],
];

/** Mark of a deck that was deleted: nothing may be stored under its id again. */
const RETIRED = 'retired';
/** A growing deck reports its size each time it passes another step. */
const REPORT_STEP = 5 * 1024 * 1024;

export interface PutResult {
  existed: boolean;
  full?: true;
  retired?: true;
  /** Set when the deck passed another reporting step: its size now. */
  grownTo?: number;
}

export interface SlideUpload {
  n: number;
  size: ImageSize;
  /** The caller has checked that it matches `data`. */
  hash: string;
  data: ArrayBuffer;
}

export interface StoredImage {
  n: number;
  size: ImageSize;
  hash: string;
  bytes: number;
}

/** The slide images of one deck. Addressed by deck id. */
export class DeckDO extends SqliteObject {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env, MIGRATIONS);
  }

  /**
   * Sending the same image to the same slot again writes nothing. An image that would take the
   * deck past its byte limit is not stored, which is checked here so uploads in parallel count.
   */
  async put({ n, size, hash, data }: SlideUpload): Promise<PutResult> {
    // An upload still in flight when its deck was deleted must not leave anything behind.
    if (this.ctx.storage.kv.get(RETIRED)) return { existed: false, retired: true };
    this.ensureSchema();
    const current = this.#slot(n, size);
    if (current?.hash === hash) return { existed: true };
    const before = this.#total();
    const after = before - (current?.bytes ?? 0) + data.byteLength;
    if (after > LIMITS.deckBytes) return { existed: false, full: true };
    this.ctx.storage.sql.exec(
      'INSERT OR REPLACE INTO images (n, size, hash, bytes, data) VALUES (?, ?, ?, ?, ?)',
      n,
      size,
      hash,
      data.byteLength,
      data,
    );
    const grew = Math.floor(after / REPORT_STEP) > Math.floor(before / REPORT_STEP);
    return grew ? { existed: false, grownTo: after } : { existed: false };
  }

  async slot(n: number, size: ImageSize): Promise<{ hash: string; bytes: number } | null> {
    return this.#exists() ? this.#slot(n, size) : null;
  }

  async get(hash: string): Promise<ArrayBuffer | null> {
    if (!this.#exists()) return null;
    const row = this.ctx.storage.sql
      .exec<{ data: ArrayBuffer }>('SELECT data FROM images WHERE hash = ? LIMIT 1', hash)
      .toArray()[0];
    return row?.data ?? null;
  }

  async list(): Promise<StoredImage[]> {
    if (!this.#exists()) return [];
    return this.ctx.storage.sql
      .exec<{ n: number; size: ImageSize; hash: string; bytes: number }>(
        'SELECT n, size, hash, bytes FROM images ORDER BY n, size',
      )
      .toArray();
  }

  async totalBytes(): Promise<number> {
    return this.#exists() ? this.#total() : 0;
  }

  /** Erases the images of a deck that lives on and may be uploaded again. */
  async destroy(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }

  /** Erases the images of a deleted deck, for good. */
  async retire(): Promise<void> {
    await this.ctx.storage.deleteAll();
    this.ctx.storage.kv.put(RETIRED, true);
  }

  #slot(n: number, size: ImageSize): { hash: string; bytes: number } | null {
    const rows = this.ctx.storage.sql.exec<{ hash: string; bytes: number }>(
      'SELECT hash, bytes FROM images WHERE n = ? AND size = ?',
      n,
      size,
    );
    return rows.toArray()[0] ?? null;
  }

  #total(): number {
    return this.ctx.storage.sql
      .exec<{ total: number }>('SELECT COALESCE(SUM(bytes), 0) AS total FROM images')
      .one().total;
  }

  /** Reading a deck that was never written must not create anything. */
  #exists(): boolean {
    return schemaVersion(this.ctx.storage.sql) > 0;
  }
}
