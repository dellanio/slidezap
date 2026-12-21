import { runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { imageHash } from '../src/lib/crypto.js';
import { call, errorCode, productionEnv } from './helpers.js';
import { connect, fakeHash, makeDeck, postJson } from './room-helpers.js';

const bytes = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;
const base64 = (data: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(data)));
const deckStub = (id: string) => env.DECK.get(env.DECK.idFromName(id));

describe('DeckDO', () => {
  it('stores each image once per slot, even when two slides are identical', async () => {
    const deck = deckStub('deck-put');
    const data = bytes('cover');
    const hash = await imageHash(data);
    expect(hash).toMatch(/^[0-9a-f]{32}$/);

    expect(await deck.put({ n: 1, size: 1280, hash, data })).toEqual({ existed: false });
    expect(await deck.put({ n: 1, size: 1280, hash, data })).toEqual({ existed: true });
    expect(await deck.put({ n: 2, size: 1280, hash, data })).toEqual({ existed: false });
    expect(await deck.list()).toEqual([
      { n: 1, size: 1280, hash, bytes: 5 },
      { n: 2, size: 1280, hash, bytes: 5 },
    ]);
    expect(await deck.totalBytes()).toBe(10);
    expect(new Uint8Array((await deck.get(hash)) as ArrayBuffer)).toEqual(new Uint8Array(data));

    await deck.destroy();
    expect(await deck.get(hash)).toBeNull();
    expect(await deck.totalBytes()).toBe(0);
  });

  it('writes nothing when a deck is only read', async () => {
    const deck = deckStub('deck-never');
    expect(await deck.get('0'.repeat(32))).toBeNull();
    expect(await deck.list()).toEqual([]);
    await runInDurableObject(deck, (_deck, state) => {
      expect(
        state.storage.sql.exec("SELECT name FROM sqlite_master WHERE name = 'meta'").toArray(),
      ).toEqual([]);
    });
  });
});

describe('GET /img/:deckId/:hash', () => {
  it('serves the image as immutable and then from the cache', async () => {
    const data = bytes('slide one');
    const hash = await imageHash(data);
    const deck = deckStub('deck-img');
    await deck.put({ n: 1, size: 1920, hash, data });

    const response = await call(`/img/deck-img/${hash}`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/webp');
    expect(response.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(await response.arrayBuffer()).toEqual(data);

    await deck.destroy();
    const cached = await call(`/img/deck-img/${hash}?again=1`);
    expect(await cached.arrayBuffer()).toEqual(data);
  });

  it.each([
    `/img/deck-img/${'0'.repeat(32)}`,
    `/img/deck-img/${'A'.repeat(32)}`,
    '/img/deck-img/short',
    `/img/bad%20id/${'0'.repeat(32)}`,
  ])('answers 404 without caching for %s', async (path) => {
    const response = await call(path);
    expect(response.status).toBe(404);
    expect(response.headers.get('cache-control')).toBeNull();
  });
});

async function devBody(deckId: string) {
  const data = bytes(`image of ${deckId}`);
  const hash = await imageHash(data);
  const deck = { ...makeDeck(2), deckId };
  return { deck, hash, images: [{ n: 1, size: 1280, hash, base64: base64(data) }] };
}

interface DevRoom {
  id: string;
  code: string;
  audienceUrl: string;
  screenPin: string;
  remoteUrl: string;
}

describe('emulator-only rooms', () => {
  it('creates a room that can be paired, watched and ended', async () => {
    const { deck, hash, images } = await devBody('deck-dev');
    const response = await postJson('/api/dev/rooms', { deck, images });
    expect(response.status).toBe(201);
    const room = await response.json<DevRoom>();
    expect(room.audienceUrl).toBe(`${env.APP_ORIGIN}/j/${room.code}`);
    expect(room.screenPin).toMatch(/^\d{6}$/);
    expect(room.remoteUrl).toMatch(
      new RegExp(`^${env.APP_ORIGIN}/remote/${room.code}#[A-Za-z0-9_-]{43}$`),
    );
    expect((await call(`/img/deck-dev/${hash}`)).status).toBe(200);

    for (const [kind, secret] of [
      ['screen', room.screenPin],
      ['remote', room.remoteUrl.split('#')[1]],
    ]) {
      const paired = await postJson('/api/pair', { code: room.code, kind, secret });
      expect(paired.status).toBe(204);
    }
    const phone = await connect(room.code, 'audience');
    await phone.next('snapshot');

    const ended = await postJson(`/api/dev/rooms/${room.code}/end`, {});
    expect(await ended.json()).toMatchObject({ summary: { durationMin: 0 } });
    expect(await phone.closed()).toBe(4000);
  });

  it('refuses images that do not match their hash, and broken decks', async () => {
    const { deck, images } = await devBody('deck-bad');
    const [image] = images;
    const post = async (body: unknown) =>
      errorCode(await postJson('/api/dev/rooms', body as object));

    expect(await post({ deck, images: [{ ...image, hash: fakeHash(1, 1280) }] })).toBe(
      'invalid_input',
    );
    expect(await post({ deck: { ...deck, slides: [] }, images: [] })).toBe('invalid_input');
    for (const url of ['javascript:alert(1)', 'data:text/html,x', 'https://user:pw@example.com']) {
      const links = [{ id: 'x', slide: 1, label: 'x', url }];
      expect(await post({ deck: { ...deck, links }, images: [] })).toBe('invalid_input');
    }
  });

  it.each(['/api/dev/rooms', '/api/dev/rooms/ABCD/end'])(
    'does not exist outside the emulators: %s',
    async (path) => {
      const response = await call(path, { method: 'POST', body: '{}' }, productionEnv());
      expect(response.status).toBe(404);
      expect(await errorCode(response)).toBe('not_found');
    },
  );
});
