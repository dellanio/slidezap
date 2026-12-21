import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';

// Talks to the emulators directly, as a browser holding a valid ID token would.
const auth = `http://${env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1`;
const documents = `http://${env.FIRESTORE_EMULATOR_HOST}/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents`;

let idToken = '';
let uid = '';

function firestore(path: string, token: string | null, init: RequestInit = {}) {
  const headers = new Headers({ 'content-type': 'application/json' });
  if (token) headers.set('authorization', `Bearer ${token}`);
  return fetch(`${documents}/${path}`, { ...init, headers });
}

const write = (value: string): RequestInit => ({
  method: 'PATCH',
  body: JSON.stringify({ fields: { title: { stringValue: value } } }),
});

beforeAll(async () => {
  const response = await fetch(`${auth}/accounts:signUp?key=demo-key`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      email: `rules-${crypto.randomUUID()}@example.test`,
      password: 'correct-horse-battery',
      returnSecureToken: true,
    }),
  });
  expect(response.status).toBe(200);
  ({ idToken, localId: uid } = await response.json<{ idToken: string; localId: string }>());
});

describe('Firestore rules', () => {
  // The user's own documents are the most permissive case a rule could plausibly allow.
  const paths = () => [`users/${uid}`, 'decks/deck-1', 'decks/deck-1/private/notes'];

  it('let the service account through', async () => {
    for (const path of paths()) {
      expect((await firestore(path, 'owner', write('seed'))).status).toBe(200);
      expect((await firestore(path, 'owner')).status).toBe(200);
    }
  });

  it.each([
    ['a signed-in user', () => idToken],
    ['an anonymous client', () => null],
  ])('deny every read and write to %s', async (_name, token) => {
    for (const path of paths()) {
      expect((await firestore(path, token())).status).toBe(403);
      expect((await firestore(path, token(), write('changed'))).status).toBe(403);
      expect((await firestore(path, token(), { method: 'DELETE' })).status).toBe(403);
    }
    expect((await firestore('decks', token())).status).toBe(403);
  });
});
