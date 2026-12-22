import { env } from 'cloudflare:workers';
import { CLOSE, type Deck, type MeResponse, type RoomListResponse } from '@slidezap/protocol';
import { exportPKCS8, generateKeyPair, importPKCS8, SignJWT } from 'jose';
import { beforeAll, describe, expect, it } from 'vitest';
import { operatorToken } from '../../../scripts/lib/operator.mjs';
import { operatorAudience, requireOperator } from '../src/auth/operator.js';
import type { Env } from '../src/env.js';
import {
  api,
  breakFirestore,
  dumpDatabase,
  newUser,
  openApiRoom,
  read,
  readyDeck,
  finish,
  roomOf,
  uploadAll,
} from './account-helpers.js';
import { call, errorCode, productionEnv } from './helpers.js';
import { connect, connectDevice } from './room-helpers.js';

const takedown = (roomId: string, token: string | null = 'owner') => send({ roomId }, token);

const send = (body: object, token: string | null = 'owner') =>
  call('/api/admin/takedown', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: JSON.stringify(body),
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

  it('binds a token to its target, room or presentation', async () => {
    const forDeck = await sign({ room: 'deck:r1' });
    await expect(check(forDeck)).rejects.toMatchObject({ code: 'unauthenticated' });
    const asDeck = new Request('https://slidezap.test', {
      headers: { Authorization: `Bearer ${await sign()}` },
    });
    await expect(requireOperator(asDeck, production, 'deck:r1')).rejects.toMatchObject({
      code: 'unauthenticated',
    });
  });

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

  /** The stored images of a deck, asked of the object that holds them and not of a cache. */
  const stored = (deckId: string, hash: string) =>
    env.DECK.get(env.DECK.idFromName(deckId)).get(hash);

  const imagesOf = (deck: Deck) => deck.slides.flatMap((slide) => [slide.h1280, slide.h1920]);

  it('erases the slide images, and lets the owner send the PDF again', async () => {
    const user = await newUser();
    const deck = await readyDeck(user);
    const room = await openApiRoom(user, deck.id);
    const hashes = imagesOf(deck);
    expect(await stored(deck.id, hashes[0] as string)).not.toBeNull();

    const response = await takedown(room.id);

    expect(await response.json()).toEqual({ done: true, images: 'erased' });
    for (const hash of hashes) {
      expect(await stored(deck.id, hash)).toBeNull();
      expect((await call(`/img/${deck.id}/${hash}`)).status).toBe(404);
    }
    expect(await read(`decks/${deck.id}`)).toMatchObject({ imagesState: 'purged', slides: [] });
    expect([...(await dumpDatabase()).keys()]).not.toContain(`pendingPurges/${deck.id}`);
    await uploadAll(user, deck);
    expect((await finish(user, deck)).imagesState).toBe('ready');
  });

  it('erases the images of one presentation, with a token made for it', async () => {
    const user = await newUser();
    const deck = await readyDeck(user);

    const response = await send({ deckId: deck.id });

    expect(await response.json()).toEqual({ done: true, images: 'erased' });
    expect(await stored(deck.id, imagesOf(deck)[0] as string)).toBeNull();
    expect((await send({ deckId: 'no-such-deck' })).status).toBe(404);
    expect((await send({ deckId: deck.id }, user.token)).status).toBe(401);
    expect((await send({ deckId: deck.id, roomId: 'x' })).status).toBe(400);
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
