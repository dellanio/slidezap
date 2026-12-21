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
  async put({ n, size, hash, data }: SlideUpload): Promise<{ existed: boolean; full?: true }> {
    this.ensureSchema();
    const current = this.#slot(n, size);
    if (current?.hash === hash) return { existed: true };
    const others = this.#total() - (current?.bytes ?? 0);
    if (others + data.byteLength > LIMITS.deckBytes) return { existed: false, full: true };
    this.ctx.storage.sql.exec(
      'INSERT OR REPLACE INTO images (n, size, hash, bytes, data) VALUES (?, ?, ?, ?, ?)',
      n,
      size,
      hash,
      data.byteLength,
      data,
    );
    return { existed: false };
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

  async destroy(): Promise<void> {
    await this.ctx.storage.deleteAll();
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
