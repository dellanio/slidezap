import { LIMITS, type ImageSize } from '@slidezap/protocol';
import type { Env } from '../env.js';
import { schemaVersion, SqliteObject, type Migrations } from '../lib/migrate.js';
import { imageBucket, type Bucket } from './bucket.js';

/*
 * The slot is the key, not the hash: two identical slides (a repeated section cover) share a
 * hash and both must be recorded. `data` is null when the image is in the bucket.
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
/** Images of the bucket kept in memory: the slides on screen now, in both sizes. */
const COPIES = 12;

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

/**
 * The slide images of one deck. Addressed by deck id. With a bucket, the bytes go there and this
 * object keeps the list; without one, it keeps both.
 */
export class DeckDO extends SqliteObject {
  /** Images on their way to the bucket. */
  readonly #sending = new Set<Promise<PutResult>>();
  /** The removal under way. It waits for the images being sent, and new ones wait for it. */
  #removing: Promise<void> | null = null;
  /** The last images read from the bucket, oldest first. */
  readonly #copies = new Map<string, Promise<ArrayBuffer | null>>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env, MIGRATIONS);
  }

  /** On the prototype, so tests can put another in its place. */
  get bucket(): Bucket | null {
    return imageBucket(this.env);
  }

  /**
   * Sending the same image to the same slot again writes nothing. An image that would take the
   * deck past its byte limit is not stored, which is checked here so uploads in parallel count.
   */
  async put(upload: SlideUpload): Promise<PutResult> {
    while (this.#removing) await this.#removing.catch(() => {});
    const { bucket } = this;
    const refusal = this.#refuse(upload);
    if (refusal || !bucket) return refusal ?? this.#record(upload, upload.data);

    // Asked again once it is there: others were stored, or the deck deleted, in the meantime.
    const sent = bucket
      .put(this.#prefix() + upload.hash, upload.data)
      .then(() => this.#refuse(upload) ?? this.#record(upload, null));
    this.#sending.add(sent);
    try {
      return await sent;
    } finally {
      this.#sending.delete(sent);
    }
  }

  async slot(n: number, size: ImageSize): Promise<{ hash: string; bytes: number } | null> {
    return this.#exists() ? this.#slot(n, size) : null;
  }

  async get(hash: string): Promise<ArrayBuffer | null> {
    if (!this.#exists()) return null;
    const row = this.ctx.storage.sql
      .exec<{ data: ArrayBuffer | null }>('SELECT data FROM images WHERE hash = ? LIMIT 1', hash)
      .toArray()[0];
    return row ? (row.data ?? this.#copy(hash)) : null;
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

  /** Erases from the bucket what no slide uses: replaced images, and ones never recorded. */
  async tidy(): Promise<void> {
    if (!this.#exists()) return;
    await this.#remove(async (bucket) => {
      const prefix = this.#prefix();
      const used = (await this.list()).map((image) => prefix + image.hash);
      await bucket?.clear(prefix, new Set(used));
    });
  }

  /** Erases the images of a deck that lives on and may be uploaded again. */
  async destroy(): Promise<void> {
    await this.#remove(async (bucket) => {
      await this.ctx.storage.deleteAll();
      this.#copies.clear();
      await bucket?.clear(this.#prefix());
    });
  }

  /** Erases the images of a deleted deck, for good. */
  async retire(): Promise<void> {
    // At once, for the uploads that end while the removal waits for them.
    this.ctx.storage.kv.put(RETIRED, true);
    await this.#remove(async (bucket) => {
      await this.ctx.storage.deleteAll();
      this.ctx.storage.kv.put(RETIRED, true);
      this.#copies.clear();
      await bucket?.clear(this.#prefix());
    });
  }

  /**
   * One removal at a time, and none while an image is on its way, or it could land right after.
   * The bucket is asked what it holds, so repeating a removal that failed finishes it.
   */
  async #remove(work: (bucket: Bucket | null) => Promise<void>): Promise<void> {
    while (this.#removing) await this.#removing.catch(() => {});
    const removal = Promise.allSettled(this.#sending).then(() => work(this.bucket));
    this.#removing = removal;
    try {
      await removal;
    } finally {
      this.#removing = null;
    }
  }

  /** Where the images of this deck are in the bucket. The id of the object comes from the deck's. */
  #prefix(): string {
    return `decks/${this.ctx.id.toString()}/`;
  }

  /** Read from the bucket once, however many phones ask for it. */
  #copy(hash: string): Promise<ArrayBuffer | null> {
    const copy =
      this.#copies.get(hash) ??
      this.bucket?.get(this.#prefix() + hash).catch((error: unknown) => {
        // Not kept, so that the next one to ask tries again.
        this.#copies.delete(hash);
        throw error;
      }) ??
      Promise.resolve(null);
    this.#copies.delete(hash);
    this.#copies.set(hash, copy);
    for (const oldest of this.#copies.keys()) {
      if (this.#copies.size <= COPIES) break;
      this.#copies.delete(oldest);
    }
    return copy;
  }

  /** Why this image is not to be stored, if there is a reason. */
  #refuse({ n, size, hash, data }: SlideUpload): PutResult | null {
    // An upload still in flight when its deck was deleted must not leave anything behind.
    if (this.ctx.storage.kv.get(RETIRED)) return { existed: false, retired: true };
    if (!this.#exists()) return null;
    if (this.#slot(n, size)?.hash === hash) return { existed: true };
    return this.#totalWith(n, size, data) > LIMITS.deckBytes
      ? { existed: false, full: true }
      : null;
  }

  #record({ n, size, hash, data }: SlideUpload, kept: ArrayBuffer | null): PutResult {
    this.ensureSchema();
    const before = this.#total();
    const after = this.#totalWith(n, size, data);
    this.ctx.storage.sql.exec(
      'INSERT OR REPLACE INTO images (n, size, hash, bytes, data) VALUES (?, ?, ?, ?, ?)',
      n,
      size,
      hash,
      data.byteLength,
      kept,
    );
    const grew = Math.floor(after / REPORT_STEP) > Math.floor(before / REPORT_STEP);
    return grew ? { existed: false, grownTo: after } : { existed: false };
  }

  /** The size of the deck once this image takes its slot. */
  #totalWith(n: number, size: ImageSize, data: ArrayBuffer): number {
    return this.#total() - (this.#slot(n, size)?.bytes ?? 0) + data.byteLength;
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
