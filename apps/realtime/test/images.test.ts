import { runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { imageHash } from '../src/lib/crypto.js';
import { call } from './helpers.js';
import { connect, makeDeck, openTestRoom, pairCookie, value } from './room-helpers.js';

const bytes = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;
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

  it('keeps no copy when the cache is off, so a deleted image is gone at once', async () => {
    const data = bytes('own server');
    const hash = await imageHash(data);
    const deck = deckStub('deck-uncached');
    await deck.put({ n: 1, size: 1920, hash, data });

    const own = { ...env, IMAGE_CACHE: 'off' };
    const path = `/img/deck-uncached/${hash}`;
    expect(await (await call(path, undefined, own)).arrayBuffer()).toEqual(data);
    await deck.destroy();
    expect((await call(path, undefined, own)).status).toBe(404);
    expect((await call(path)).status).toBe(404);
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

describe('a room opened on the object', () => {
  it('can be paired, watched and ended, with its images served', async () => {
    const data = bytes('image of a talk');
    const hash = await imageHash(data);
    await deckStub('deck-talk').put({ n: 1, size: 1280, hash, data });
    const room = await openTestRoom({ ...makeDeck(2), deckId: 'deck-talk' });
    expect((await call(`/img/deck-talk/${hash}`)).status).toBe(200);

    await pairCookie(room, 'screen');
    await pairCookie(room, 'remote');
    const phone = await connect(room.code, 'audience');
    await phone.next('snapshot');

    expect(value(await room.stub.end(room.roomId))).toMatchObject({ durationMin: 0 });
    expect(await phone.closed()).toBe(4000);
  });
});
