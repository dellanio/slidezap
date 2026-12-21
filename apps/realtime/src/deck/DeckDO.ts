import type { ImageSize } from '@slidezap/protocol';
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

  /** Sending the same image to the same slot again writes nothing. */
  async put({ n, size, hash, data }: SlideUpload): Promise<{ existed: boolean }> {
    this.ensureSchema();
    const current = this.ctx.storage.sql
      .exec<{ hash: string }>('SELECT hash FROM images WHERE n = ? AND size = ?', n, size)
      .toArray()[0];
    if (current?.hash === hash) return { existed: true };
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
    if (!this.#exists()) return 0;
    return this.ctx.storage.sql
      .exec<{ total: number }>('SELECT COALESCE(SUM(bytes), 0) AS total FROM images')
      .one().total;
  }

  async destroy(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }

  /** Reading a deck that was never written must not create anything. */
  #exists(): boolean {
    return schemaVersion(this.ctx.storage.sql) > 0;
  }
}
