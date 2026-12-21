import { CLOSE, type MeResponse, type RoomListResponse } from '@slidezap/protocol';
import { exportPKCS8, generateKeyPair, importPKCS8, SignJWT } from 'jose';
import { beforeAll, describe, expect, it } from 'vitest';
import { operatorToken } from '../../../scripts/lib/operator.mjs';
import { operatorAudience, requireOperator } from '../src/auth/operator.js';
import type { Env } from '../src/env.js';
import {
  api,
  breakFirestore,
  newUser,
  openApiRoom,
  read,
  readyDeck,
  roomOf,
} from './account-helpers.js';
import { call, errorCode, productionEnv } from './helpers.js';
import { connect, connectDevice } from './room-helpers.js';

const takedown = (roomId: string, token: string | null = 'owner') =>
  call('/api/admin/takedown', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: JSON.stringify({ roomId }),
  });

describe('the operator token on a real project', () => {
  let production: Env;
  let key: CryptoKey;
  let otherKey: CryptoKey;

  beforeAll(async () => {
    const pair = await generateKeyPair('RS256', { extractable: true });
    key = pair.privateKey;
    otherKey = (await generateKeyPair('RS256')).privateKey;
    production = {
      ...productionEnv(),
      FIREBASE_SERVICE_ACCOUNT: JSON.stringify({
        client_email: 'worker@example.com',
        private_key: await exportPKCS8(pair.privateKey),
      }),
    };
  });

  interface Claims {
    room?: string;
    issuer?: string;
    audience?: string;
    age?: number;
    signer?: CryptoKey;
  }

  function sign({ room = 'r1', issuer, audience, age = 0, signer }: Claims = {}) {
    const issued = Math.floor(Date.now() / 1000) - age;
    return new SignJWT({ room })
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuer(issuer ?? 'worker@example.com')
      .setAudience(audience ?? operatorAudience(production))
      .setIssuedAt(issued)
      .setExpirationTime(issued + 3600)
      .sign(signer ?? key);
  }

  const check = (token: string, workerEnv = production) =>
    requireOperator(
      new Request('https://slidezap.test', { headers: { Authorization: `Bearer ${token}` } }),
      workerEnv,
      'r1',
    );

  it('accepts a fresh token of the service account for that room', async () => {
    await expect(check(await sign())).resolves.toBeUndefined();
  });

  it('accepts what the admin script signs', async () => {
    const account = JSON.parse(production.FIREBASE_SERVICE_ACCOUNT as string) as {
      client_email: string;
      private_key: string;
    };
    const token = await operatorToken(
      { importPKCS8, SignJWT },
      account,
      production.APP_ORIGIN,
      'r1',
    );
    await expect(check(token)).resolves.toBeUndefined();
  });

  it('[T3] refuses anything else', async () => {
    const refused = [
      await sign({ room: 'r2' }),
      await sign({ issuer: 'intruder@example.com' }),
      // What the Worker signs for Google must not open this door.
      await sign({ audience: 'https://oauth2.googleapis.com/token' }),
      await sign({ age: 600 }),
      await sign({ signer: otherKey }),
      'owner',
      'not.a.token',
    ];
    for (const token of refused) {
      await expect(check(token)).rejects.toMatchObject({ code: 'unauthenticated' });
    }
    const bare = { ...production, FIREBASE_SERVICE_ACCOUNT: undefined };
    await expect(check(await sign(), bare)).rejects.toMatchObject({ code: 'unauthenticated' });
  });
});

describe('POST /api/admin/takedown', () => {
  it('asks for the operator', async () => {
    const user = await newUser();
    const room = await openApiRoom(user, (await readyDeck(user)).id);
    for (const token of [null, user.token, 'owner-not']) {
      const response = await takedown(room.id, token);
      expect(response.status).toBe(401);
      expect(await errorCode(response)).toBe('unauthenticated');
    }
    expect(await roomOf(room.code).outcome(room.id)).toEqual({ ok: true, value: null });
  });

  it('takes a live talk off the air and frees the account', async () => {
    const user = await newUser();
    const deck = await readyDeck(user);
    const room = await openApiRoom(user, deck.id);
    const screen = await connectDevice(
      { roomId: room.id, code: room.code, stub: roomOf(room.code) },
      'screen',
    );
    const phone = await connect(room.code, 'audience');
    await phone.next('snapshot');

    expect((await takedown(room.id)).status).toBe(200);

    expect([CLOSE.ended, CLOSE.notFound]).toContain(await phone.closed());
    await screen.closed();
    expect((await call(`/api/j/${room.code}/state`)).status).toBe(410);
    expect(await read(`rooms/${room.id}`)).toMatchObject({ status: 'ended', linksUntil: null });
    const me = await (await api(user, 'GET', '/api/me')).json<MeResponse>();
    expect(me.usage.liveRoomId).toBeNull();
    const list = await (await api(user, 'GET', '/api/rooms')).json<RoomListResponse>();
    expect(list.rooms[0]?.summary).toMatchObject({ uniqueDevices: 0 });
    // Again, with nothing left to do.
    expect((await takedown(room.id)).status).toBe(200);
  });

  it('takes the links page down even with the database out', async () => {
    const user = await newUser();
    const room = await openApiRoom(user, (await readyDeck(user)).id);
    expect((await api(user, 'POST', `/api/rooms/${room.id}/end`)).status).toBe(200);
    expect((await call(`/api/j/${room.code}/state`)).status).toBe(200);

    const down = breakFirestore();
    try {
      expect((await takedown(room.id)).status).toBe(503);
    } finally {
      down.mockRestore();
    }
    expect((await call(`/api/j/${room.code}/state`)).status).toBe(410);
    expect((await takedown(room.id)).status).toBe(200);
    expect(await read(`rooms/${room.id}`)).toMatchObject({ linksUntil: null });
  });

  it('knows no room it has no record of', async () => {
    expect((await takedown('ZZZZnothing')).status).toBe(404);
    expect((await takedown('a/b')).status).toBe(400);
  });
});
