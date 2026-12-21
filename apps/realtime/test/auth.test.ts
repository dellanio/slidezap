import { env } from 'cloudflare:workers';
import { exportJWK, generateKeyPair, SignJWT, UnsecuredJWT, type JWK } from 'jose';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { JWKS_URL, KeyCache, sharedKeys, verifyIdToken } from '../src/auth/idToken.js';
import { routes } from '../src/routes.js';
import { call, errorCode, productionEnv } from './helpers.js';

const production = productionEnv();
let privateKey: CryptoKey;
let otherKey: CryptoKey;
let publicJwk: JWK & { kid: string };

beforeAll(async () => {
  const pair = await generateKeyPair('RS256', { extractable: true });
  privateKey = pair.privateKey;
  otherKey = (await generateKeyPair('RS256')).privateKey;
  publicJwk = { ...(await exportJWK(pair.publicKey)), kid: 'key-1', alg: 'RS256', use: 'sig' };
});

const seconds = () => Math.floor(Date.now() / 1000);

function claims(project: string, over: Record<string, unknown> = {}) {
  return {
    aud: project,
    iss: `https://securetoken.google.com/${project}`,
    sub: 'uid-1',
    iat: seconds() - 10,
    exp: seconds() + 3600,
    auth_time: seconds() - 10,
    email: 'ada@example.com',
    email_verified: true,
    name: 'Ada',
    ...over,
  };
}

function sign(over: Record<string, unknown> = {}, key = privateKey, kid = 'key-1') {
  return new SignJWT(claims('slidezap', over)).setProtectedHeader({ alg: 'RS256', kid }).sign(key);
}

const jwks = (keys: object[] = [publicJwk], maxAge = 3600) =>
  Response.json({ keys }, { headers: { 'Cache-Control': `public, max-age=${maxAge}` } });

/** Serves the key set and nothing else: a refused token must not reach the database. */
function serveKeys(answer: () => Response = () => jwks()) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    if (String(input) !== JWKS_URL) throw new Error('unexpected request');
    return answer();
  });
}

const me = (token: string | null) =>
  call('/api/me', token ? { headers: { Authorization: token } } : {}, production);

beforeEach(() => sharedKeys.clear());
afterEach(() => {
  sharedKeys.clear();
  vi.restoreAllMocks();
});

describe('ID tokens on a real project', () => {
  it('accepts a signed token and reads who it is', async () => {
    serveKeys();
    expect(await verifyIdToken(await sign(), production)).toEqual({
      uid: 'uid-1',
      email: 'ada@example.com',
      emailVerified: true,
      name: 'Ada',
    });
  });

  const account = routes.filter((route) => route.account);

  it.each(account.map((route) => [route.method, route.pattern]))(
    '[T3] answers 401 on %s %s without a token',
    async (method, pattern) => {
      const path = pattern.replace(':id', 'x').replace(':n', '1').replace(':size', '1280');
      const response = await call(path, { method }, production);
      expect(response.status).toBe(401);
      expect(await errorCode(response)).toBe('unauthenticated');
    },
  );

  const refused: [string, () => Promise<string> | string][] = [
    ['not a bearer header', async () => `Basic ${await sign()}`],
    ['garbage', () => 'Bearer not.a.token'],
    ['expired', async () => `Bearer ${await sign({ exp: seconds() - 1 })}`],
    ['of another project', async () => `Bearer ${await sign({ aud: 'other-project' })}`],
    [
      'of another issuer',
      async () => `Bearer ${await sign({ iss: 'https://securetoken.google.com/other' })}`,
    ],
    ['signed with another key', async () => `Bearer ${await sign({}, otherKey)}`],
    ['signed with an unknown key id', async () => `Bearer ${await sign({}, privateKey, 'key-9')}`],
    ['without a signature', () => `Bearer ${new UnsecuredJWT(claims('slidezap')).encode()}`],
    [
      'signed with a shared secret',
      async () =>
        `Bearer ${await new SignJWT(claims('slidezap'))
          .setProtectedHeader({ alg: 'HS256', kid: 'key-1' })
          .sign(new Uint8Array(32))}`,
    ],
    ['issued in the future', async () => `Bearer ${await sign({ iat: seconds() + 600 })}`],
    [
      'authenticated in the future',
      async () => `Bearer ${await sign({ auth_time: seconds() + 600 })}`,
    ],
    ['without auth_time', async () => `Bearer ${await sign({ auth_time: undefined })}`],
    ['without a subject', async () => `Bearer ${await sign({ sub: '' })}`],
    ['with an endless subject', async () => `Bearer ${await sign({ sub: 'a'.repeat(129) })}`],
    ['with a path as subject', async () => `Bearer ${await sign({ sub: 'a/b' })}`],
  ];

  it.each(refused)('[T3] refuses a token %s', async (_name, header) => {
    serveKeys();
    const response = await me(await header());
    expect(response.status).toBe(401);
    expect(await errorCode(response)).toBe('unauthenticated');
  });

  it('answers 503 when the keys cannot be fetched', async () => {
    serveKeys(() => new Response('no', { status: 500 }));
    const response = await me(`Bearer ${await sign()}`);
    expect(response.status).toBe(503);
    expect(await errorCode(response)).toBe('unavailable');
  });
});

describe('ID tokens of the emulator', () => {
  const unsigned = (project: string, over?: Record<string, unknown>) =>
    new UnsecuredJWT(claims(project, over)).encode();

  it('are accepted unsigned, with every other claim still checked', async () => {
    const project = env.FIREBASE_PROJECT_ID;
    await expect(verifyIdToken(unsigned(project), env)).resolves.toMatchObject({ uid: 'uid-1' });
    for (const token of [
      unsigned('other'),
      unsigned(project, { exp: seconds() - 1 }),
      `${unsigned(project)}c2lnbmVk`,
    ]) {
      await expect(verifyIdToken(token, env)).rejects.toMatchObject({ code: 'unauthenticated' });
    }
  });

  it('[T3] are refused when the demo project has no Auth emulator', async () => {
    const half = { ...env, FIREBASE_AUTH_EMULATOR_HOST: undefined };
    await expect(verifyIdToken(unsigned(env.FIREBASE_PROJECT_ID), half)).rejects.toMatchObject({
      code: 'unauthenticated',
    });
  });
});

describe('key cache', () => {
  it('keeps the keys for max-age', async () => {
    const fetcher = vi.fn(async () => jwks([publicJwk], 100));
    const keys = new KeyCache();
    await keys.find('key-1', fetcher, 0);
    await keys.find('key-1', fetcher, 99_000);
    expect(fetcher).toHaveBeenCalledTimes(1);
    await keys.find('key-1', fetcher, 100_000);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('fetches again for an unknown key id at most once a minute', async () => {
    const fetcher = vi.fn(async () => jwks());
    const keys = new KeyCache();
    await keys.find('key-1', fetcher, 0);
    expect(await keys.find('new', fetcher, 1000)).toBeNull();
    expect(await keys.find('newer', fetcher, 2000)).toBeNull();
    expect(await keys.find('new', fetcher, 60_999)).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(2);
    await keys.find('new', fetcher, 61_000);
    expect(fetcher).toHaveBeenCalledTimes(3);
  });
});
