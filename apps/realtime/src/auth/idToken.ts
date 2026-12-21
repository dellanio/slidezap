/* Verification of Firebase ID tokens. */
import { decodeJwt, decodeProtectedHeader, importJWK, jwtVerify, type JWK } from 'jose';
import { isEmulated, type Env } from '../env.js';
import { HttpError } from '../http/respond.js';

export const JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

const DEFAULT_MAX_AGE_SECONDS = 5 * 60;
const UNKNOWN_KID_INTERVAL_MS = 60_000;
const CLOCK_SKEW_SECONDS = 30;
const UID_MAX = 128;

export interface IdTokenUser {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
}

export interface IdTokenDeps {
  keys?: KeyCache;
  fetch?: typeof fetch;
  now?: () => number;
}

/** Google's public keys, kept for as long as the response says they are good. */
export class KeyCache {
  #keys = new Map<string, JWK>();
  #expiresAt = 0;
  #forcedAt = Number.NEGATIVE_INFINITY;

  clear(): void {
    this.#keys.clear();
    this.#expiresAt = 0;
    this.#forcedAt = Number.NEGATIVE_INFINITY;
  }

  async find(kid: string, fetcher: typeof fetch, now: number): Promise<JWK | null> {
    if (now >= this.#expiresAt) {
      await this.#load(fetcher, now);
    } else if (!this.#keys.has(kid) && now - this.#forcedAt >= UNKNOWN_KID_INTERVAL_MS) {
      // A rotation may have happened; the limit keeps made-up key ids from hammering Google.
      this.#forcedAt = now;
      await this.#load(fetcher, now);
    }
    return this.#keys.get(kid) ?? null;
  }

  async #load(fetcher: typeof fetch, now: number): Promise<void> {
    try {
      const response = await fetcher(JWKS_URL, { signal: AbortSignal.timeout(5000) });
      if (!response.ok) throw new Error('unexpected status');
      const { keys } = await response.json<{ keys: (JWK & { kid: string })[] }>();
      if (!keys.length) throw new Error('empty key set');
      const maxAge = /max-age=(\d+)/.exec(response.headers.get('cache-control') ?? '')?.[1];
      this.#keys = new Map(keys.map((key) => [key.kid, key]));
      this.#expiresAt = now + Number(maxAge ?? DEFAULT_MAX_AGE_SECONDS) * 1000;
    } catch {
      throw new HttpError('unavailable', 'signing keys are unreachable');
    }
  }
}

export const sharedKeys = new KeyCache();

const refused = () => new HttpError('unauthenticated', 'invalid ID token');

function parts(token: string) {
  try {
    return { header: decodeProtectedHeader(token), payload: decodeJwt(token) };
  } catch {
    throw refused();
  }
}

export async function verifyIdToken(
  token: string,
  env: Env,
  deps: IdTokenDeps = {},
): Promise<IdTokenUser> {
  const now = deps.now?.() ?? Date.now();
  const { header, payload } = parts(token);

  if (header.alg === 'none') {
    // Only the Auth emulator issues unsigned tokens.
    if (!isEmulated(env) || !token.endsWith('.')) throw refused();
  } else {
    if (header.alg !== 'RS256' || typeof header.kid !== 'string') throw refused();
    const fetcher = deps.fetch ?? ((input, init) => fetch(input, init));
    const jwk = await (deps.keys ?? sharedKeys).find(header.kid, fetcher, now);
    if (!jwk) throw refused();
    try {
      await jwtVerify(token, await importJWK(jwk, 'RS256'), {
        algorithms: ['RS256'],
        currentDate: new Date(now),
      });
    } catch {
      throw refused();
    }
  }

  const { aud, iss, exp, iat, sub } = payload;
  const authTime = payload['auth_time'];
  const seconds = Math.floor(now / 1000);
  const past = (value: unknown) =>
    typeof value === 'number' && value <= seconds + CLOCK_SKEW_SECONDS;
  const project = env.FIREBASE_PROJECT_ID;
  if (
    aud !== project ||
    iss !== `https://securetoken.google.com/${project}` ||
    typeof exp !== 'number' ||
    exp <= seconds ||
    !past(iat) ||
    !past(authTime) ||
    typeof sub !== 'string' ||
    !isUid(sub)
  ) {
    throw refused();
  }

  return {
    uid: sub,
    email: typeof payload['email'] === 'string' ? payload['email'] : null,
    emailVerified: payload['email_verified'] === true,
    name: typeof payload['name'] === 'string' ? payload['name'] : null,
  };
}

/** The uid names a database document, so it cannot be anything that would change the path. */
function isUid(sub: string): boolean {
  return sub.length > 0 && sub.length <= UID_MAX && !sub.includes('/') && !/^\.{1,2}$/.test(sub);
}
