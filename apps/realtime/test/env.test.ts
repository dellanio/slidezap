import { createScheduledController } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { checkEnv, isEmulated, type Env } from '../src/env.js';
import worker from '../src/index.js';
import { routes } from '../src/routes.js';
import { call, errorCode, productionEnv } from './helpers.js';

const LOCKED: [string, Partial<Env>][] = [
  ['Firestore emulator', { FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' }],
  ['Auth emulator', { FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099' }],
  ['empty emulator variable', { FIRESTORE_EMULATOR_HOST: '' }],
];

describe.each(LOCKED)('real project with %s', (_name, emulator) => {
  const locked = { ...productionEnv(), ...emulator };
  const paths = [
    ...routes.map(({ method, pattern }) => [method, pattern.replace('*', 'handler')] as const),
    ['GET', '/api/nope'] as const,
    ['POST', '/api/config'] as const,
    ['GET', '/ws/ABCD/audience'] as const,
    ['GET', '/img/deck/hash'] as const,
  ];

  it.each(paths)('answers 500 on %s %s', async (method, path) => {
    const response = await call(path, { method }, locked);
    expect(response.status).toBe(500);
    if (method !== 'HEAD') expect(await errorCode(response)).toBe('internal');
  });

  it('refuses to run the cron', async () => {
    const run = worker.scheduled(createScheduledController(), locked);
    await expect(run).rejects.toThrow();
  });
});

describe('checkEnv', () => {
  it('accepts production and the demo project', async () => {
    expect(checkEnv(productionEnv())).toBe(true);
    expect(checkEnv(env)).toBe(true);
    expect((await call('/api/nope', {}, productionEnv())).status).toBe(404);
    await worker.scheduled(createScheduledController(), env);
  });

  it('takes the sign-up check whole or not at all', () => {
    const site = { TURNSTILE_SITE_KEY: 'a' };
    const secret = { TURNSTILE_SECRET: 'b' };
    expect(checkEnv({ ...productionEnv(), ...site, ...secret })).toBe(true);
    expect(checkEnv({ ...productionEnv(), TURNSTILE_SITE_KEY: '', TURNSTILE_SECRET: '' })).toBe(
      true,
    );
    expect(checkEnv({ ...productionEnv(), ...site })).toBe(false);
    expect(checkEnv({ ...productionEnv(), ...secret })).toBe(false);
  });

  it('only calls a demo project with both emulators emulated', () => {
    expect(isEmulated(env)).toBe(true);
    expect(isEmulated(productionEnv())).toBe(false);
    expect(isEmulated({ ...env, FIREBASE_PROJECT_ID: 'slidezap' })).toBe(false);
    expect(isEmulated({ ...env, FIREBASE_AUTH_EMULATOR_HOST: '' })).toBe(false);
  });
});
