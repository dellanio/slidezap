import type {
  Deck,
  DeckDetailResponse,
  DeckImagesResponse,
  DeckListResponse,
  DeckResponse,
  ImageUploadResponse,
} from '@slidezap/protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { imageHash } from '../src/lib/crypto.js';
import {
  api,
  deckOf,
  dumpDatabase,
  finish,
  newDeck,
  newUser,
  openApiRoom,
  read,
  readyDeck,
  sendImage,
  slideList,
  unconfirm,
  uploadAll,
  webp,
  write,
  type TestUser,
} from './account-helpers.js';
import { call, errorCode } from './helpers.js';
import { useMemoryBucket } from './memory-bucket.js';

afterEach(() => {
  vi.restoreAllMocks();
});

const detail = async (user: TestUser, id: string) =>
  (await api(user, 'GET', `/api/decks/${id}`)).json<DeckDetailResponse>();

async function outcome(response: Response): Promise<string> {
  return response.ok ? String(response.status) : errorCode(response);
}

const link = (url: string, over: object = {}) => ({
  id: 'l1',
  slide: 1,
  label: 'Docs',
  url,
  active: true,
  ...over,
});

describe('presentations', () => {
  it('are only sent by who confirmed the e-mail', async () => {
    const user = await newUser();
    const deck = await newDeck(user, 1);
    await uploadAll(user, deck);
    const database = await dumpDatabase();

    // The same person, as Firebase tells of somebody who has not opened the link yet.
    const unconfirmed = await unconfirm(user);
    for (const refused of [
      await api(unconfirmed, 'POST', '/api/decks', { title: 'Another', slideCount: 1 }),
      await sendImage(unconfirmed, deck.id, 1, 1280, webp('another image')),
      await api(unconfirmed, 'POST', `/api/decks/${deck.id}/finish`, { slides: slideList(1) }),
    ]) {
      expect(refused.status).toBe(403);
      expect(await errorCode(refused)).toBe('email_not_verified');
    }
    expect(await dumpDatabase()).toEqual(database);

    // What was already there stays in reach.
    expect((await detail(unconfirmed, deck.id)).deck.id).toBe(deck.id);
    expect((await api(unconfirmed, 'DELETE', `/api/decks/${deck.id}`)).status).toBe(204);
  });

  it('are created, listed, changed and deleted', async () => {
    const user = await newUser();
    const deck = await newDeck(user, 3, '  My talk  ');
    expect(deck).toMatchObject({
      title: 'My talk',
      slideCount: 3,
      imagesState: 'uploading',
      slides: [],
      plannedMinutes: null,
      linkCount: 0,
      rev: 1,
    });
    expect(deck.id).toMatch(/^[A-Za-z0-9]{22}$/);
    expect(await read(`users/${user.uid}`)).toMatchObject({ deckCount: 1 });

    const patched = await api(user, 'PATCH', `/api/decks/${deck.id}`, {
      rev: 1,
      title: 'Renamed',
      plannedMinutes: 25,
      settings: { theme: 'escura', reactions: ['clap'] },
      links: [link('https://example.com/a')],
      notes: { '2': 'Say hello' },
    });
    expect(patched.status).toBe(200);
    expect((await patched.json<DeckResponse>()).deck).toMatchObject({
      title: 'Renamed',
      linkCount: 1,
      rev: 2,
    });
    expect(await detail(user, deck.id)).toMatchObject({
      deck: { title: 'Renamed', plannedMinutes: 25, rev: 2 },
      links: [link('https://example.com/a')],
      notes: { '2': 'Say hello' },
    });

    const list = await (await api(user, 'GET', '/api/decks')).text();
    expect((JSON.parse(list) as DeckListResponse).decks).toHaveLength(1);
    expect(list).not.toContain('Say hello');
    expect(list).not.toContain('example.com/a');

    expect((await api(user, 'DELETE', `/api/decks/${deck.id}`)).status).toBe(204);
    expect((await api(user, 'GET', `/api/decks/${deck.id}`)).status).toBe(404);
    expect(await read(`users/${user.uid}`)).toMatchObject({ deckCount: 0 });
    for (const path of ['', '/private/links', '/private/notes']) {
      expect(await read(`decks/${deck.id}${path}`)).toBeNull();
    }
  });

  it('refuses a change based on an old revision', async () => {
    const user = await newUser();
    const deck = await newDeck(user);
    const patch = (title: string) => api(user, 'PATCH', `/api/decks/${deck.id}`, { rev: 1, title });
    const answers = await Promise.all([patch('one'), patch('two')]);
    expect((await Promise.all(answers.map(outcome))).sort()).toEqual(['200', 'conflict']);
    const later = await patch('three');
    expect(later.status).toBe(409);
    expect(await errorCode(later)).toBe('conflict');
    expect((await detail(user, deck.id)).deck.rev).toBe(2);
  });

  it('[T6] never passes 10, even when created all at once', async () => {
    const user = await newUser();
    const create = () => api(user, 'POST', '/api/decks', { title: 'x', slideCount: 1 });
    for (let i = 0; i < 7; i += 1) expect((await create()).status).toBe(201);
    const answers = await Promise.all(Array.from({ length: 7 }, create));
    const results = await Promise.all(answers.map(outcome));
    expect(results.sort()).toEqual([
      '201',
      '201',
      '201',
      'deck_limit',
      'deck_limit',
      'deck_limit',
      'deck_limit',
    ]);
    const list = await (await api(user, 'GET', '/api/decks')).json<DeckListResponse>();
    expect(list.decks).toHaveLength(10);
    expect(await read(`users/${user.uid}`)).toMatchObject({ deckCount: 10 });
  });

  it.each([
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'https://user:password@example.com/',
    'https://user@example.com/',
    'file:///etc/hosts',
  ])('[T11] refuses the link %s', async (url) => {
    const user = await newUser();
    const deck = await newDeck(user);
    const before = await dumpDatabase();
    const response = await api(user, 'PATCH', `/api/decks/${deck.id}`, {
      rev: 1,
      links: [link('https://example.com'), link(url, { id: 'l2' })],
    });
    expect(response.status).toBe(400);
    expect(await errorCode(response)).toBe('invalid_input');
    expect(await dumpDatabase()).toEqual(before);
  });
});

describe('image upload', () => {
  it('can be resumed, and finishes only when everything is there', async () => {
    const user = await newUser();
    const deck = await newDeck(user, 2);
    const data = webp('first');
    const sent = await sendImage(user, deck.id, 1, 1280, data);
    const answer = await sent.json<ImageUploadResponse>();
    expect(answer).toEqual({ hash: await imageHash(data), bytes: data.byteLength });
    const again = await sendImage(user, deck.id, 1, 1280, data);
    expect(await again.json()).toEqual(answer);
    expect((await sendImage(user, deck.id, 2, 1920)).status).toBe(200);

    const present = await api(user, 'GET', `/api/decks/${deck.id}/images`);
    expect(await present.json<DeckImagesResponse>()).toEqual({
      present: [
        [1, 1280],
        [2, 1920],
      ],
    });

    const early = await api(user, 'POST', `/api/decks/${deck.id}/finish`, {
      slides: slideList(2),
    });
    expect(early.status).toBe(409);
    expect(await errorCode(early)).toBe('images_missing');
    const short = await api(user, 'POST', `/api/decks/${deck.id}/finish`, {
      slides: slideList(1),
    });
    expect(await errorCode(short)).toBe('invalid_input');

    await uploadAll(user, deck);
    const ready = await finish(user, deck);
    expect(ready).toMatchObject({ imagesState: 'ready', rev: deck.rev + 1 });
    expect(ready.slides).toHaveLength(2);
    expect(ready.slides[0]?.h1280).toMatch(/^[0-9a-f]{32}$/);
    const stored = await deckOf(deck.id).totalBytes();
    expect(ready.bytes).toBe(stored);
    expect((await detail(user, deck.id)).deck).toEqual(ready);
  });

  it('refuses what is not a small WebP matching its hash', async () => {
    const user = await newUser();
    const deck = await newDeck(user, 2);
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 13, 1]);
    const cases: [Promise<Response>, number, string][] = [
      [sendImage(user, deck.id, 0, 1280), 400, 'invalid_input'],
      [sendImage(user, deck.id, 3, 1280), 400, 'invalid_input'],
      [sendImage(user, deck.id, 1, 640), 400, 'invalid_input'],
      [
        sendImage(user, deck.id, 1, 1280, webp('a'), { 'Content-Type': 'image/png' }),
        415,
        'unsupported_media',
      ],
      [sendImage(user, deck.id, 1, 1280, png), 415, 'unsupported_media'],
      [
        sendImage(user, deck.id, 1, 1280, webp('a'), { 'X-Content-SHA256': '0'.repeat(64) }),
        400,
        'invalid_input',
      ],
      [
        sendImage(user, deck.id, 1, 1280, webp('a'), { 'X-Content-SHA256': 'abc' }),
        400,
        'invalid_input',
      ],
      [sendImage(user, deck.id, 1, 1280, webp('big', 1_500_001)), 413, 'too_large'],
    ];
    for (const [request, status, code] of cases) {
      const response = await request;
      expect([response.status, await errorCode(response)]).toEqual([status, code]);
    }
    expect(await deckOf(deck.id).list()).toEqual([]);
    expect((await sendImage(user, deck.id, 1, 1280, webp('big', 1_500_000))).status).toBe(200);
  });

  it('keeps a presentation under 25 MB', async () => {
    const user = await newUser();
    const deck = await newDeck(user, 10);
    const results: string[] = [];
    for (let i = 0; i < 18; i += 1) {
      const size = i % 2 ? 1920 : 1280;
      const data = webp(`big-${i}`, 1_500_000);
      results.push(
        await outcome(await sendImage(user, deck.id, Math.floor(i / 2) + 1, size, data)),
      );
    }
    expect(results).toEqual([...Array<string>(17).fill('200'), 'too_large']);
  });

  it('starts over when the PDF of a finished presentation is sent again', async () => {
    const user = await newUser();
    const ready = await readyDeck(user);
    await api(user, 'PATCH', `/api/decks/${ready.id}`, { rev: ready.rev, notes: { '1': 'keep' } });

    // The same image changes nothing.
    expect((await sendImage(user, ready.id, 1, 1280)).status).toBe(200);
    expect((await detail(user, ready.id)).deck.imagesState).toBe('ready');

    expect((await sendImage(user, ready.id, 1, 1280, webp('new page'))).status).toBe(200);
    expect(await detail(user, ready.id)).toMatchObject({
      deck: { imagesState: 'uploading', slides: [], bytes: 0 },
      notes: { '1': 'keep' },
    });
  });

  it('keeps its images in the bucket, without the replaced ones, until it is deleted', async () => {
    const { objects } = useMemoryBucket();
    const user = await newUser();
    const ready = await readyDeck(user);
    expect(objects.size).toBe(4);

    expect((await sendImage(user, ready.id, 1, 1280, webp('new page'))).status).toBe(200);
    expect(objects.size).toBe(5);
    const again = await finish(user, ready);
    expect(objects.size).toBe(4);
    const [first] = again.slides;
    expect(await (await call(`/img/${ready.id}/${first?.h1280}`)).arrayBuffer()).toEqual(
      webp('new page').buffer,
    );

    expect((await api(user, 'DELETE', `/api/decks/${ready.id}`)).status).toBe(204);
    expect(objects.size).toBe(0);
  });

  it('brings a purged presentation back', async () => {
    const user = await newUser();
    const ready: Deck = await readyDeck(user);
    await deckOf(ready.id).destroy();
    await write({ kind: 'update', path: `decks/${ready.id}`, data: { imagesState: 'purged' } });

    await write({
      kind: 'update',
      path: `decks/${ready.id}`,
      data: { lastUsedAt: new Date(0) },
    });

    await uploadAll(user, ready);
    const back = await finish(user, ready);
    expect(back.imagesState).toBe('ready');
    // Otherwise the cleanup of unused presentations would purge it again at once.
    expect(Date.now() - (back.lastUsedAt ?? 0)).toBeLessThan(60_000);
  });

  it('leaves a presentation alone while a talk is using it', async () => {
    const user = await newUser();
    const deck = await readyDeck(user);
    await openApiRoom(user, deck.id);
    for (const response of [
      await sendImage(user, deck.id, 1, 1280, webp('other')),
      await api(user, 'DELETE', `/api/decks/${deck.id}`),
    ]) {
      expect(response.status).toBe(409);
      expect(await errorCode(response)).toBe('conflict');
    }
    expect((await detail(user, deck.id)).deck.imagesState).toBe('ready');
    expect(await deckOf(deck.id).list()).toHaveLength(4);
  });
});
