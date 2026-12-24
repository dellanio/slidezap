/*
 * Accounts of the Auth emulator and the few documents a test reads or writes in the Firestore
 * emulator. Everything is fictitious and gone when the emulators stop.
 */
import { createHash, randomUUID } from 'node:crypto';
import { expect, type APIRequestContext, type APIResponse } from '@playwright/test';

export const PROJECT = 'demo-slidezap';
export const PASSWORD = 'correct-horse-battery';

const AUTH = `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099'}`;
const DOCUMENTS = `http://${
  process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'
}/v1/projects/${PROJECT}/databases/(default)/documents`;
/** The emulators take this as the administrator. */
const ADMIN = { authorization: 'Bearer owner' };

export interface Owner {
  uid: string;
  email: string;
  password: string;
  /** ID token for the API, good for an hour. */
  token: string;
}

export const sha256 = (data: string | Uint8Array) =>
  createHash('sha256').update(data).digest('hex');

export const newEmail = () => `pessoa-${randomUUID()}@example.com`;

/** What the owner of the service does for each person let in. */
export async function invite(request: APIRequestContext, email: string): Promise<void> {
  const response = await request.patch(
    `${DOCUMENTS}/invites/${sha256(email.trim().toLowerCase())}`,
    {
      headers: ADMIN,
      data: {
        fields: {
          createdAt: { timestampValue: new Date().toISOString() },
          usedBy: { nullValue: null },
          usedAt: { nullValue: null },
        },
      },
    },
  );
  expect(response.status(), await response.text()).toBe(200);
}

/** The HTTP status of a document: 200 when it exists, 404 when nothing was written. */
export async function documentStatus(request: APIRequestContext, path: string): Promise<number> {
  return (await request.get(`${DOCUMENTS}/${path}`, { headers: ADMIN })).status();
}

/** Every document of a collection, as the database returns it. */
export async function listDocuments(
  request: APIRequestContext,
  collection: string,
): Promise<string[]> {
  const response = await request.get(`${DOCUMENTS}/${collection}?pageSize=300`, { headers: ADMIN });
  expect(response.status()).toBe(200);
  const body = (await response.json()) as { documents?: { name: string }[] };
  return (body.documents ?? []).map((document) => document.name);
}

async function authCall<T>(request: APIRequestContext, path: string, data: object): Promise<T> {
  const response = await request.post(`${AUTH}/identitytoolkit.googleapis.com/v1/${path}`, {
    data,
  });
  expect(response.status(), await response.text()).toBe(200);
  return (await response.json()) as T;
}

/** Opens the link of the last confirmation e-mail sent to this address. */
export async function confirmEmail(request: APIRequestContext, email: string): Promise<void> {
  let link = '';
  await expect
    .poll(async () => {
      const response = await request.get(`${AUTH}/emulator/v1/projects/${PROJECT}/oobCodes`);
      const { oobCodes } = (await response.json()) as {
        oobCodes: { email: string; requestType: string; oobLink: string }[];
      };
      const sent = oobCodes.filter(
        (code) => code.email === email && code.requestType === 'VERIFY_EMAIL',
      );
      link = sent.at(-1)?.oobLink ?? '';
      return link;
    })
    .not.toBe('');
  expect((await request.get(link)).status()).toBe(200);
}

/** The account as it was before its e-mail was confirmed. */
export async function unconfirmEmail(request: APIRequestContext, owner: Owner): Promise<void> {
  const response = await request.post(
    `${AUTH}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:update`,
    { headers: ADMIN, data: { localId: owner.uid, emailVerified: false } },
  );
  expect(response.status(), await response.text()).toBe(200);
}

/** A new ID token for somebody who already has an account, and their uid. */
export async function signInToken(
  request: APIRequestContext,
  email: string,
  password = PASSWORD,
): Promise<Owner> {
  const { localId, idToken } = await authCall<{ localId: string; idToken: string }>(
    request,
    'accounts:signInWithPassword?key=demo-key',
    { email, password, returnSecureToken: true },
  );
  return { uid: localId, email, password, token: idToken };
}

export interface AccountOptions {
  verified?: boolean;
  invited?: boolean;
  name?: string | null;
}

/** A fresh person with an account, ready to use the API or to type the password on the site. */
export async function newOwner(
  request: APIRequestContext,
  { verified = true, invited = true, name = 'Marina Exemplo' }: AccountOptions = {},
): Promise<Owner> {
  const email = newEmail();
  const credentials = { email, password: PASSWORD, returnSecureToken: true };
  const signedUp = await authCall<{ localId: string; idToken: string }>(
    request,
    'accounts:signUp?key=demo-key',
    credentials,
  );
  if (name) {
    await authCall(request, 'accounts:update?key=demo-key', {
      idToken: signedUp.idToken,
      displayName: name,
    });
  }
  if (verified) {
    await authCall(request, 'accounts:sendOobCode?key=demo-key', {
      requestType: 'VERIFY_EMAIL',
      idToken: signedUp.idToken,
    });
    await confirmEmail(request, email);
  }
  // A token issued after the changes carries them.
  const owner = await signInToken(request, email);
  if (invited) {
    await invite(request, email);
    // The first visit creates the account.
    const me = await api(request, owner, 'GET', '/api/me');
    expect(((await me.json()) as { status: string }).status).toBe('active');
  }
  return owner;
}

export function api(
  request: APIRequestContext,
  owner: Owner,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  options: { data?: unknown; headers?: Record<string, string> } = {},
): Promise<APIResponse> {
  return request.fetch(path, {
    method,
    data: options.data,
    headers: { authorization: `Bearer ${owner.token}`, ...options.headers },
  });
}

/** `api`, for a call that must work. */
export async function apiJson<T>(
  request: APIRequestContext,
  owner: Owner,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  options: { data?: unknown; headers?: Record<string, string> } = {},
): Promise<T> {
  const response = await api(request, owner, method, path, options);
  expect(response.ok(), `${method} ${path}: ${response.status()} ${await response.text()}`).toBe(
    true,
  );
  return (response.status() === 204 ? undefined : await response.json()) as T;
}
