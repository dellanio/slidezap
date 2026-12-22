/* The only code that talks to Firestore, over its REST API. */
import { importPKCS8, SignJWT } from 'jose';
import { isEmulated, type Env } from '../env.js';
import { HttpError } from '../http/respond.js';
import { decodeFields, encodeFields, encodeValue, type Data, type Fields } from './values.js';

const SCOPE = 'https://www.googleapis.com/auth/datastore';
export const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const TOKEN_TTL_MS = 50 * 60 * 1000;
const RETRY_WAITS_MS = [100, 300];
const TIMEOUT_MS = 8000;
const TRANSACTION_ATTEMPTS = 8;
const BACKOFF_FIRST_MS = 200;
const BACKOFF_MAX_MS = 2000;
/** Another writer got there first: the whole transaction is worth running again. */
const CONTENTION = new Set(['ABORTED', 'ALREADY_EXISTS', 'FAILED_PRECONDITION']);

export interface StoredDoc {
  id: string;
  data: Data;
}

export type Write =
  | { kind: 'set'; path: string; data: object; isNew?: boolean }
  /** Changes only the named top-level fields of a document that exists. */
  | { kind: 'update'; path: string; data: object }
  | { kind: 'delete'; path: string };

export interface Filter {
  field: string;
  /** `EQUAL` when not given. */
  op?: 'EQUAL' | 'LESS_THAN';
  value: string | Date;
}

export interface Query {
  collection: string;
  /** All must hold. A range together with another field needs an index in the repository. */
  where: Filter | readonly Filter[];
  /** Newest first, unless `ascending`. */
  orderBy?: string;
  ascending?: boolean;
  limit: number;
}

interface RestDocument {
  name: string;
  fields?: Fields;
}

class FirestoreError extends HttpError {
  readonly status: string;

  constructor(status: string) {
    super(CONTENTION.has(status) ? 'unavailable' : 'internal', 'database request failed');
    this.status = status;
  }
}

const unavailable = () => new HttpError('unavailable', 'database is unreachable');
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * A pause before trying a contended transaction again. Callers that collided were let go together,
 * and a transaction takes several round trips: over a shorter span they would all collide again.
 */
export function backoff(attempt: number, random = Math.random): number {
  return random() * Math.min(BACKOFF_FIRST_MS * 2 ** (attempt - 1), BACKOFF_MAX_MS);
}

/** `fetch` with two more tries on network trouble, 5xx and 429. */
async function fetchRetrying(url: string, init: RequestInit, sent: () => void): Promise<Response> {
  for (let attempt = 0; ; attempt += 1) {
    sent();
    // A network failure or timeout is the same as no response.
    const response = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch(() => null);
    if (response && response.status < 500 && response.status !== 429) return response;
    await response?.body?.cancel();
    const wait = RETRY_WAITS_MS[attempt];
    if (wait === undefined) throw unavailable();
    await sleep(wait);
  }
}

let cachedToken: { account: string; value: string; until: number } | null = null;

export function clearTokenCache(): void {
  cachedToken = null;
}

async function accessToken(env: Env, sent: () => void): Promise<string> {
  // The emulator accepts this in place of a service account, and nothing else does.
  if (isEmulated(env)) return 'owner';

  const account = env.FIREBASE_SERVICE_ACCOUNT;
  if (!account) throw unavailable();
  const now = Date.now();
  if (cachedToken?.account === account && now < cachedToken.until) return cachedToken.value;

  let assertion: string;
  try {
    const { client_email, private_key } = JSON.parse(account) as {
      client_email: string;
      private_key: string;
    };
    assertion = await new SignJWT({ scope: SCOPE })
      .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
      .setIssuer(client_email)
      .setSubject(client_email)
      .setAudience(TOKEN_URL)
      .setIssuedAt(Math.floor(now / 1000))
      .setExpirationTime(Math.floor(now / 1000) + 3600)
      .sign(await importPKCS8(private_key, 'RS256'));
  } catch {
    // Never let the parse error through: it could quote the key.
    throw new HttpError('internal', 'service account is not usable');
  }

  const response = await fetchRetrying(
    TOKEN_URL,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }).toString(),
    },
    sent,
  );
  if (!response.ok) throw unavailable();
  const { access_token } = await response.json<{ access_token: string }>();
  cachedToken = { account, value: access_token, until: now + TOKEN_TTL_MS };
  return access_token;
}

export class Firestore {
  readonly #env: Env;
  readonly #root: string;
  readonly #url: string;
  #requests = 0;

  /** Calls sent out so far, retries included. The platform caps them per invocation. */
  get requests(): number {
    return this.#requests;
  }

  constructor(env: Env) {
    this.#env = env;
    this.#root = `projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents`;
    const origin = isEmulated(env)
      ? `http://${env.FIRESTORE_EMULATOR_HOST}`
      : 'https://firestore.googleapis.com';
    this.#url = `${origin}/v1/${this.#root}`;
  }

  async #post<T>(suffix: string, body: object): Promise<T> {
    const sent = () => {
      this.#requests += 1;
    };
    const response = await fetchRetrying(
      `${this.#url}${suffix}`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${await accessToken(this.#env, sent)}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      },
      sent,
    );
    if (response.ok) return response.json<T>();
    // A token refused before its time: the next call asks for another.
    if (response.status === 401) clearTokenCache();
    const failure = await response.json<unknown>().catch(() => null);
    const first = (Array.isArray(failure) ? failure[0] : failure) as {
      error?: { status?: string };
    } | null;
    throw new FirestoreError(first?.error?.status ?? 'UNKNOWN');
  }

  /** The documents at the given paths, in order; null where there is none. */
  async get(paths: readonly string[], transaction?: string): Promise<(StoredDoc | null)[]> {
    const names = paths.map((path) => `${this.#root}/${path}`);
    const results = await this.#post<{ found?: RestDocument }[]>(':batchGet', {
      documents: names,
      transaction,
    });
    const found = new Map<string, StoredDoc>();
    for (const { found: document } of results) {
      if (document) found.set(document.name, toStored(document));
    }
    return names.map((name) => found.get(name) ?? null);
  }

  async query({ collection, where, orderBy, ascending, limit }: Query): Promise<StoredDoc[]> {
    const filters = [where].flat().map(({ field, op = 'EQUAL', value }) => ({
      fieldFilter: { field: { fieldPath: field }, op, value: encodeValue(value) },
    }));
    const results = await this.#post<{ document?: RestDocument }[]>(':runQuery', {
      structuredQuery: {
        from: [{ collectionId: collection }],
        ...(filters.length === 1 && { where: filters[0] }),
        ...(filters.length > 1 && { where: { compositeFilter: { op: 'AND', filters } } }),
        ...(orderBy && {
          orderBy: [
            { field: { fieldPath: orderBy }, direction: ascending ? 'ASCENDING' : 'DESCENDING' },
          ],
        }),
        limit,
      },
    });
    return results.flatMap(({ document }) => (document ? [toStored(document)] : []));
  }

  async commit(writes: readonly Write[], transaction?: string): Promise<void> {
    await this.#post(':commit', {
      writes: writes.map((write) => this.#toRest(write)),
      transaction,
    });
  }

  #toRest(write: Write): object {
    const name = `${this.#root}/${write.path}`;
    if (write.kind === 'delete') return { delete: name };
    const update = { name, fields: encodeFields(write.data) };
    if (write.kind === 'update') {
      return {
        update,
        updateMask: { fieldPaths: Object.keys(write.data) },
        currentDocument: { exists: true },
      };
    }
    return write.isNew ? { update, currentDocument: { exists: false } } : { update };
  }

  /**
   * Reads and writes as one step. `run` queues its writes and may be called again from the
   * start when someone else changed what it read, so it must have no other effects.
   */
  async transaction<T>(run: (tx: Transaction) => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt += 1) {
      const { transaction: id } = await this.#post<{ transaction: string }>(
        ':beginTransaction',
        {},
      );
      const tx = new Transaction(this, id);
      try {
        const result = await run(tx);
        if (tx.writes.length) await this.commit(tx.writes, id);
        else await this.#rollback(id);
        return result;
      } catch (error) {
        await this.#rollback(id);
        if (!(error instanceof FirestoreError && CONTENTION.has(error.status))) throw error;
        if (attempt >= TRANSACTION_ATTEMPTS) throw unavailable();
        await sleep(backoff(attempt));
      }
    }
  }

  /** Releases the locks early. Failing to is harmless: the transaction expires by itself. */
  async #rollback(transaction: string): Promise<void> {
    await this.#post(':rollback', { transaction }).catch(() => {});
  }
}

export class Transaction {
  readonly writes: Write[] = [];
  readonly #db: Firestore;
  readonly #id: string;

  constructor(db: Firestore, id: string) {
    this.#db = db;
    this.#id = id;
  }

  get(...paths: string[]): Promise<(StoredDoc | null)[]> {
    return this.#db.get(paths, this.#id);
  }

  create(path: string, data: object): void {
    this.writes.push({ kind: 'set', path, data, isNew: true });
  }

  set(path: string, data: object): void {
    this.writes.push({ kind: 'set', path, data });
  }

  update(path: string, data: object): void {
    this.writes.push({ kind: 'update', path, data });
  }

  delete(path: string): void {
    this.writes.push({ kind: 'delete', path });
  }
}

function toStored({ name, fields }: RestDocument): StoredDoc {
  return { id: name.slice(name.lastIndexOf('/') + 1), data: decodeFields(fields ?? {}) };
}
