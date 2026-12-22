import { env } from 'cloudflare:workers';
import type { MeResponse } from '@slidezap/protocol';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { runDailyCleanup } from '../src/cron.js';
import { DeckDO } from '../src/deck/DeckDO.js';
import {
  api,
  deckOf,
  newDeck,
  newUser,
  openApiRoom,
  quotaDecks,
  read,
  readyDeck,
  resetDatabase,
  roomOf,
  sendImage,
  write,
} from './account-helpers.js';
import { connect } from './room-helpers.js';

const DAY = 24 * 3_600_000;
const ago = (days: number) => new Date(Date.now() - days * DAY);

beforeEach(async () => {
  await resetDatabase();
  vi.restoreAllMocks();
});

const age = (deckId: string, days: number) =>
  write({ kind: 'update', path: `decks/${deckId}`, data: { lastUsedAt: ago(days) } });

function endedRoom(id: string, reportUntil: Date) {
  return [
    {
      kind: 'set' as const,
      path: `rooms/${id}`,
      data: { ownerUid: 'someone', code: 'ABCD', status: 'ended', reportUntil },
    },
    { kind: 'set' as const, path: `rooms/${id}/report/full`, data: { slides: [] } },
  ];
}

describe('unused presentations', () => {
  it('lose their images after 90 days and keep links and notes', async () => {
    const user = await newUser();
    const stale = await readyDeck(user);
    await api(user, 'PATCH', `/api/decks/${stale.id}`, { rev: stale.rev, notes: { '1': 'keep' } });
    const recent = await readyDeck(user);
    const abandoned = await newDeck(user, 1);
    await sendImage(user, abandoned.id, 1, 1280);
    await age(stale.id, 91);
    await age(recent.id, 89);
    await age(abandoned.id, 91);

    const log = await runDailyCleanup(env);

    expect(log).toMatchObject({ removed: { decks: 2 }, failed: 0 });
    for (const id of [stale.id, abandoned.id]) {
      expect(await read(`decks/${id}`)).toMatchObject({
        imagesState: 'purged',
        slides: [],
        bytes: 0,
      });
      expect(await deckOf(id).list()).toEqual([]);
      expect(await quotaDecks()).not.toHaveProperty(id);
      expect(await read(`pendingPurges/${id}`)).toBeNull();
    }
    expect(await read(`decks/${stale.id}/private/notes`)).toMatchObject({
      bySlide: { '1': 'keep' },
    });
    expect(await read(`decks/${recent.id}`)).toMatchObject({ imagesState: 'ready' });
    expect(await deckOf(recent.id).list()).toHaveLength(4);
    // The same presentation takes the PDF again.
    expect((await sendImage(user, stale.id, 1, 1280)).status).toBe(200);
    expect(await deckOf(stale.id).list()).toHaveLength(1);
  });

  it('are retried when the images could not be erased', async () => {
    const user = await newUser();
    const deck = await readyDeck(user);
    await age(deck.id, 100);
    vi.spyOn(DeckDO.prototype, 'destroy').mockRejectedValueOnce(new Error('object is down'));

    expect(await runDailyCleanup(env)).toMatchObject({ failed: 1 });
    expect(await read(`pendingPurges/${deck.id}`)).not.toBeNull();
    expect(await deckOf(deck.id).list()).toHaveLength(4);

    expect(await runDailyCleanup(env)).toMatchObject({ removed: { purges: 1 }, failed: 0 });
    expect(await read(`pendingPurges/${deck.id}`)).toBeNull();
    expect(await deckOf(deck.id).list()).toEqual([]);
  });

  it('are spared when sent again before the owed erasure', async () => {
    const user = await newUser();
    const deck = await readyDeck(user);
    await write({
      kind: 'set',
      path: `pendingPurges/${deck.id}`,
      data: { ownerUid: user.uid, createdAt: new Date() },
    });

    await runDailyCleanup(env);

    expect(await read(`pendingPurges/${deck.id}`)).toBeNull();
    expect(await deckOf(deck.id).list()).toHaveLength(4);
  });
});

describe('expired reports', () => {
  it('go with their report documents, and the others stay', async () => {
    await write(...endedRoom('old', ago(1)), ...endedRoom('new', ago(-1)));

    expect(await runDailyCleanup(env)).toMatchObject({ removed: { reports: 1 } });

    expect(await read('rooms/old')).toBeNull();
    expect(await read('rooms/old/report/full')).toBeNull();
    expect(await read('rooms/new')).not.toBeNull();
    expect(await read('rooms/new/report/full')).not.toBeNull();
  });
});

describe('talks stuck as live', () => {
  it('are closed when the room is over or gone, and a talk going on is left alone', async () => {
    const [ongoing, vanished, unsaved] = await Promise.all([newUser(), newUser(), newUser()]);
    const rooms = [];
    for (const user of [ongoing, vanished, unsaved]) {
      const deck = await readyDeck(user);
      rooms.push(await openApiRoom(user, deck.id));
    }
    const [live, gone, over] = rooms as [
      (typeof rooms)[number],
      (typeof rooms)[number],
      (typeof rooms)[number],
    ];
    await roomOf(gone.code).destroy(gone.id);
    const phone = await connect(live.code, 'audience');
    // Ended on the object while the database was not told.
    await write({
      kind: 'update',
      path: `rooms/${over.id}`,
      data: { status: 'live', summary: null },
    });
    await roomOf(over.code).end(over.id);
    await write({ kind: 'update', path: `users/${unsaved.uid}`, data: { liveRoomId: over.id } });

    await runDailyCleanup(env);

    expect(await read(`rooms/${live.id}`)).toMatchObject({ status: 'live' });
    expect(phone.closeCode).toBeNull();
    for (const id of [gone.id, over.id]) {
      expect(await read(`rooms/${id}`)).toMatchObject({ status: 'ended' });
    }
    for (const user of [vanished, unsaved]) {
      const me = await (await api(user, 'GET', '/api/me')).json<MeResponse>();
      expect(me.usage.liveRoomId).toBeNull();
    }
  });
});

describe('the budget of a run', () => {
  it('takes at most 20 items and leaves the rest for the next day', async () => {
    const rooms = Array.from({ length: 30 }, (_, i) => endedRoom(`room${i}`, ago(1))).flat();
    await write(...rooms);
    const user = await newUser();
    for (let i = 0; i < 3; i += 1) await age((await newDeck(user, 1)).id, 100);

    const first = await runDailyCleanup(env);
    expect(first.removed).toMatchObject({ reports: 15, decks: 3 });
    const items = Object.values(first.removed).reduce((total, count) => total + count, 0);
    expect(items).toBeLessThanOrEqual(20);

    expect((await runDailyCleanup(env)).removed.reports).toBe(15);
    expect((await runDailyCleanup(env)).removed.reports).toBe(0);
  });

  it('stays under the 50 outgoing calls of an invocation with a backlog of everything', async () => {
    const user = await newUser();
    for (let i = 0; i < 3; i += 1) await age((await newDeck(user, 1)).id, 100);
    await write(
      ...Array.from({ length: 30 }, (_, i) => ({
        kind: 'set' as const,
        path: `pendingPurges/missing${i}`,
        data: { ownerUid: user.uid, createdAt: ago(1) },
      })),
    );
    const real = globalThis.fetch;
    let calls = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      calls += 1;
      return real(input, init);
    });

    const log = await runDailyCleanup(env);

    expect(calls).toBe(log.requests);
    expect(calls).toBeLessThanOrEqual(50);
    expect(log.removed.purges).toBeGreaterThan(10);
    expect(log.removed.purges).toBeLessThanOrEqual(20);
  });
});
