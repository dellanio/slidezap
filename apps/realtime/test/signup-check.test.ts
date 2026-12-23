/* The check that whoever opens an account is a person. Turnstile's answer is replaced here. */
import { env } from 'cloudflare:workers';
import type { ConfigResponse, MeResponse } from '@slidezap/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { passesSignupCheck } from '../src/auth/signupCheck.js';
import { clearConfigCache } from '../src/db/config.js';
import type { Env } from '../src/env.js';
import { newUser, read, write, type TestUser } from './account-helpers.js';
import { call, errorCode, productionEnv } from './helpers.js';

const checked: Env = { ...env, TURNSTILE_SITE_KEY: 'site-key', TURNSTILE_SECRET: 'the-secret' };
const APPROVED = { success: true, action: 'signup', hostname: 'localhost' };

/** Answers for Turnstile and lets everything else through. Returns what was sent to it. */
function turnstile(answer: object | (() => Promise<Response>)) {
  const sent: URLSearchParams[] = [];
  const real = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (new URL(url).hostname !== 'challenges.cloudflare.com') return real(input, init);
    sent.push(new URLSearchParams(String(init?.body)));
    return typeof answer === 'function' ? answer() : Response.json(answer);
  });
  return sent;
}

const visit = (user: TestUser, workerEnv = checked) =>
  call('/api/me', { headers: { authorization: `Bearer ${user.token}` } }, workerEnv);

const join = (user: TestUser, body: object = { token: 'a-token' }, workerEnv = checked) =>
  call(
    '/api/me',
    {
      method: 'POST',
      headers: { authorization: `Bearer ${user.token}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    },
    workerEnv,
  );

const statusOf = async (response: Response) => {
  expect(response.status).toBe(200);
  return (await response.json<MeResponse>()).status;
};

const stranger = () => newUser({ invited: false, verified: false });

beforeEach(async () => {
  await write({ kind: 'set', path: 'config/app', data: { signupMode: 'open' } });
  clearConfigCache();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await write({ kind: 'delete', path: 'config/app' });
  clearConfigCache();
});

describe('with the check on', () => {
  it('tells the page the public key, and never the secret', async () => {
    const text = await (await call('/api/config', {}, checked)).text();
    expect((JSON.parse(text) as ConfigResponse).signupCheck).toBe('site-key');
    expect(text).not.toContain('the-secret');
  });

  it('asks a new person for the check and writes nothing', async () => {
    const user = await stranger();
    expect(await statusOf(await visit(user))).toBe('check');
    expect(await read(`users/${user.uid}`)).toBeNull();
  });

  it('keeps the rest of the API closed until then', async () => {
    const response = await call(
      '/api/decks',
      { headers: { authorization: `Bearer ${(await stranger()).token}` } },
      checked,
    );
    expect(response.status).toBe(403);
  });

  it('creates the account with an approved token, sending nothing about the person', async () => {
    const sent = turnstile(APPROVED);
    const user = await stranger();
    expect(await statusOf(await join(user))).toBe('active');
    expect(await read(`users/${user.uid}`)).toMatchObject({ status: 'active' });
    expect(sent.map((body) => Object.fromEntries(body))).toEqual([
      { secret: 'the-secret', response: 'a-token' },
    ]);
    expect(await statusOf(await visit(user))).toBe('active');
  });

  it.each([
    ['refused', { success: false, 'error-codes': ['timeout-or-duplicate'] }],
    ['made for another form', { ...APPROVED, action: 'login' }],
    ['made on another site', { ...APPROVED, hostname: 'example.com' }],
    ['with nothing about where it was made', { success: true }],
  ])('creates nothing with a token %s', async (_name, answer) => {
    turnstile(answer);
    const user = await stranger();
    const response = await join(user);
    expect(response.status).toBe(403);
    expect(await errorCode(response)).toBe('check_failed');
    expect(await read(`users/${user.uid}`)).toBeNull();
  });

  it.each([
    ['cannot be reached', () => Promise.reject(new TypeError('down'))],
    ['fails', () => Promise.resolve(new Response('oops', { status: 500 }))],
    ['answers something else', () => Promise.resolve(new Response('<html>'))],
  ])('creates nothing while Turnstile %s', async (_name, answer) => {
    turnstile(answer);
    const user = await stranger();
    const response = await join(user);
    expect(response.status).toBe(503);
    expect(await read(`users/${user.uid}`)).toBeNull();
  });

  it.each([[{}], [{ token: '' }], [{ token: 'x'.repeat(2049) }], [{ token: 1 }]])(
    'refuses a request without a usable token',
    async (body) => {
      const sent = turnstile(APPROVED);
      expect((await join(await stranger(), body)).status).toBe(400);
      expect(sent).toEqual([]);
    },
  );

  it('spends no token on who already has an account, or is not let in', async () => {
    const sent = turnstile(APPROVED);
    expect(await statusOf(await visit(await newUser()))).toBe('active');
    expect(await statusOf(await join(await newUser()))).toBe('active');

    await write({ kind: 'set', path: 'config/app', data: { signupMode: 'invite' } });
    clearConfigCache();
    const outsider = await stranger();
    expect(await statusOf(await visit(outsider))).toBe('waitlist');
    expect(await statusOf(await join(outsider))).toBe('waitlist');
    expect(sent).toEqual([]);
  });

  it("accepts Turnstile's own test keys in a demo project only", async () => {
    const testing = {
      success: true,
      hostname: 'example.com',
      metadata: { result_with_testing_key: true },
    };
    turnstile(testing);
    expect(await statusOf(await join(await stranger()))).toBe('active');

    const real = { ...productionEnv(), TURNSTILE_SITE_KEY: 'a', TURNSTILE_SECRET: 'b' };
    expect(await passesSignupCheck(real, 'a-token')).toBe(false);
  });
});

describe('with the check off', () => {
  it('says so, and the first visit creates the account as before', async () => {
    const config = await (await call('/api/config')).json<ConfigResponse>();
    expect(config.signupCheck).toBeNull();
    expect(await statusOf(await visit(await stranger(), env))).toBe('active');
  });

  it('takes a token that is no longer needed', async () => {
    const sent = turnstile(APPROVED);
    expect(await statusOf(await join(await stranger(), undefined, env))).toBe('active');
    expect(sent).toEqual([]);
  });
});
