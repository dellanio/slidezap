/* Accounts opened in bulk: throwaway addresses, and the warning when many arrive at once. */
import { runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import type { MeResponse } from '@slidezap/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isDisposable } from '../src/auth/disposable.js';
import { clearConfigCache } from '../src/db/config.js';
import type { Env } from '../src/env.js';
import { invite, newUser, quota, read, write, type TestUser } from './account-helpers.js';
import { call, errorCode } from './helpers.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const HOOK = 'https://hooks.example.com/a-secret-path?chat_id=1';
const watched: Env = { ...env, ALERT_WEBHOOK_URL: HOOK };
const checked: Env = { ...env, TURNSTILE_SITE_KEY: 'site-key', TURNSTILE_SECRET: 'the-secret' };

const throwaway = (domain = 'mailinator.com') => `user-${crypto.randomUUID()}@${domain}`;
const stranger = (email?: string) =>
  newUser({ invited: false, verified: false, ...(email && { email }) });
const authorization = (user: TestUser) => `Bearer ${user.token}`;

async function visit(user: TestUser, workerEnv: Env = env): Promise<string> {
  const headers = { authorization: authorization(user) };
  const response = await call('/api/me', { headers }, workerEnv);
  expect(response.status).toBe(200);
  return (await response.json<MeResponse>()).status;
}

/** Answers in the place of every other site. Returns the bodies sent to it. */
function outside(answer: () => Promise<Response>) {
  const sent: { url: string; body: unknown }[] = [];
  const real = globalThis.fetch;
  const emulators = [env.FIRESTORE_EMULATOR_HOST, env.FIREBASE_AUTH_EMULATOR_HOST];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (emulators.includes(new URL(url).host)) return real(input, init);
    sent.push({ url, body: init?.body });
    return answer();
  });
  return sent;
}

beforeEach(async () => {
  await write({ kind: 'set', path: 'config/app', data: { signupMode: 'open' } });
  clearConfigCache();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await runInDurableObject(quota(), (_quota, state) => state.storage.deleteAll());
  await write({ kind: 'delete', path: 'config/app' });
  clearConfigCache();
});

describe('throwaway addresses', () => {
  it.each([
    ['someone@mailinator.com', true],
    ['someone@MAILINATOR.com', true],
    ['someone@inbox.mailinator.com', true],
    ['"odd@gmail.com"@mailinator.com', true],
    ['someone@mailinator.com.example.org', false],
    ['mailinator.com@example.org', false],
    ['someone@ourmailinator.org', false],
    ['someone@gmail.com', false],
    ['someone@uol.com.br', false],
    ['nothing', false],
    ['', false],
  ])('%s: %s', (email, expected) => {
    expect(isDisposable(email)).toBe(expected);
  });

  it('open no account while sign-up is open, and nothing is written', async () => {
    const user = await stranger(throwaway());
    expect(await visit(user)).toBe('refused');
    expect(await read(`users/${user.uid}`)).toBeNull();

    const headers = { authorization: authorization(user) };
    const decks = await call('/api/decks', { headers });
    expect(decks.status).toBe(403);
    expect(await errorCode(decks)).toBe('waitlist');
  });

  it('are refused before the sign-up check, whose token is not spent', async () => {
    const sent = outside(async () => Response.json({ success: true }));
    const user = await stranger(throwaway());
    expect(await visit(user, checked)).toBe('refused');
    const joined = await call(
      '/api/me',
      {
        method: 'POST',
        headers: { authorization: authorization(user), 'content-type': 'application/json' },
        body: JSON.stringify({ token: 'a-token' }),
      },
      checked,
    );
    expect(await joined.json()).toMatchObject({ status: 'refused' });
    expect(sent).toEqual([]);
  });

  it('are fine for who was invited, and for who already has an account', async () => {
    const email = throwaway();
    await invite(email);
    const user = await stranger(email);
    expect(await visit(user)).toBe('active');
    expect(await visit(user)).toBe('active');
  });

  it('say nothing of the list to who would be on the waiting list anyway', async () => {
    await write({ kind: 'set', path: 'config/app', data: { signupMode: 'invite' } });
    clearConfigCache();
    expect(await visit(await stranger(throwaway()))).toBe('waitlist');
  });
});

describe('many new accounts', () => {
  it('are told once an hour, from the eighth within an hour', async () => {
    const start = Date.now();
    const add = (minutes: number) => quota().addSignup(start + minutes * MINUTE);
    for (let i = 0; i < 7; i += 1) expect(await add(i)).toBeNull();
    // The first one is over an hour old by now, so this is the seventh again.
    expect(await add(60)).toBeNull();
    expect(await add(60.5)).toBe(8);
    expect(await add(61.2)).toBeNull();
    expect(await add(62)).toBeNull();

    // An hour later it goes on: told again, once.
    const told: (number | null)[] = [];
    for (let i = 0; i < 8; i += 1) told.push(await add(122 + i / 10));
    expect(told).toEqual([null, null, null, null, null, null, null, 8]);
  });

  it('keep nothing about anyone, and nothing older than an hour', async () => {
    const now = Date.now();
    await quota().addSignup(now - 2 * HOUR);
    await quota().addSignup(now);
    const rows = await runInDurableObject(quota(), (_quota, state) =>
      state.storage.sql.exec('SELECT * FROM signups').toArray(),
    );
    expect(rows).toEqual([{ at: now, told: 0 }]);
  });

  /** Seven accounts from before, so that the next one is the eighth. */
  async function seven() {
    for (let i = 0; i < 7; i += 1) await quota().addSignup();
  }

  it('send a message with the count and nothing about the people', async () => {
    const sent = outside(async () => new Response('ok'));
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    await seven();
    const user = await stranger();
    expect(await visit(user, watched)).toBe('active');
    expect(sent.map(({ url }) => url)).toEqual([HOOK]);
    const { text } = JSON.parse(String(sent[0]?.body)) as { text: string };
    expect(text).toContain('8 contas novas na última hora');
    expect(text).not.toContain(user.email);
    expect(text).not.toContain(user.uid);
    expect(log).toHaveBeenCalledWith({ route: 'signups', lastHour: 8, sent: true });

    // The same person coming back is not a new account.
    await visit(user, watched);
    expect(sent).toHaveLength(1);
  });

  it.each([
    ['cannot be reached', () => Promise.reject(new TypeError('down'))],
    ['refuses it', () => Promise.resolve(new Response('no', { status: 403 }))],
  ])('still open the account when the address %s', async (_name, answer) => {
    outside(answer);
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    await seven();
    expect(await visit(await stranger(), watched)).toBe('active');
    expect(log).toHaveBeenCalledWith({ route: 'signups', lastHour: 8, sent: false });
    expect(JSON.stringify(log.mock.calls)).not.toContain('a-secret-path');
  });

  it('only leave a line in the log when there is no address to tell', async () => {
    const sent = outside(async () => new Response('ok'));
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    await seven();
    expect(await visit(await stranger())).toBe('active');
    expect(sent).toEqual([]);
    expect(log).toHaveBeenCalledWith({ route: 'signups', lastHour: 8, sent: false });
  });
});
