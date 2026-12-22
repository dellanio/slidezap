import { runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { CLOSE, type DeleteAccountResponse, type RoomCreateResponse } from '@slidezap/protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runDailyCleanup } from '../src/cron.js';
import { invitePath } from '../src/db/invites.js';
import { createDb } from '../src/db/index.js';
import { DeckDO } from '../src/deck/DeckDO.js';
import { eraseAccount } from '../src/retention/account.js';
import { Budget } from '../src/retention/budget.js';
import {
  api,
  deckOf,
  dumpDatabase,
  newDeck,
  newUser,
  openApiRoom,
  quotaDecks,
  read,
  readyDeck,
  roomOf,
  sendImage,
  storedObjects,
  webp,
  write,
  type TestUser,
} from './account-helpers.js';
import { errorCode } from './helpers.js';
import { connect, freshIp } from './room-helpers.js';

afterEach(() => {
  vi.restoreAllMocks();
});

const erase = (user: TestUser | null, body: unknown = { confirm: 'EXCLUIR' }) =>
  api(user, 'DELETE', '/api/me', body);

async function done(user: TestUser): Promise<boolean> {
  const response = await erase(user);
  expect(response.status).toBe(200);
  return (await response.json<DeleteAccountResponse>()).done;
}

/** Everything in the database that still points at the account. */
async function traces(user: TestUser): Promise<string[]> {
  const inviteId = (await invitePath(user.email)).split('/')[1] as string;
  return [...(await dumpDatabase())]
    .filter(([path, document]) => {
      const text = path + JSON.stringify(document.fields ?? {});
      return text.includes(user.uid) || text.includes(inviteId) || text.includes(user.email);
    })
    .map(([path]) => path);
}

const roomGone = (code: string) =>
  runInDurableObject(roomOf(code), (_room, state) => ({
    gone: state.storage.kv.get('gone'),
    tables: state.storage.sql
      .exec("SELECT name FROM sqlite_master WHERE name IN ('room', 'deck', 'meta')")
      .toArray(),
  }));

async function flag(room: RoomCreateResponse) {
  const response = await api(
    null,
    'POST',
    `/api/j/${room.code}/flag`,
    { reason: 'phishing' },
    { 'CF-Connecting-IP': freshIp() },
  );
  expect(response.status).toBe(204);
}

/** An account with one of everything: two decks, an ended talk, a live one and a report. */
async function fullAccount() {
  const user = await newUser();
  const deck = await readyDeck(user);
  await api(user, 'PATCH', `/api/decks/${deck.id}`, {
    rev: deck.rev,
    links: [{ id: 'l1', slide: 1, label: 'Docs', url: 'https://example.com/a', active: true }],
    notes: { '1': 'note' },
  });
  const draft = await newDeck(user, 1);
  expect((await sendImage(user, draft.id, 1, 1280)).status).toBe(200);
  const ended = await openApiRoom(user, deck.id);
  expect((await api(user, 'POST', `/api/rooms/${ended.id}/end`)).status).toBe(200);
  await write({
    kind: 'set',
    path: `rooms/${ended.id}/report/full`,
    data: { timeline: [] },
  });
  const live = await openApiRoom(user, deck.id);
  await flag(live);
  return { user, deck, draft, ended, live };
}

async function expectNothingLeft(account: Awaited<ReturnType<typeof fullAccount>>) {
  const { user, deck, draft, ended, live } = account;
  expect(await traces(user)).toEqual([]);
  const paths = [...(await dumpDatabase()).keys()];
  for (const id of [deck.id, draft.id, ended.id, live.id]) {
    expect(paths.filter((path) => path.includes(id))).toEqual([]);
  }
  for (const id of [deck.id, draft.id]) {
    expect(await deckOf(id).list()).toEqual([]);
    expect(await quotaDecks()).not.toHaveProperty(id);
  }
  for (const { code } of [ended, live]) {
    expect(await roomGone(code)).toEqual({ gone: true, tables: [] });
  }
}

describe('DELETE /api/me', () => {
  it('[T9] leaves nothing of the account behind, live talk included', async () => {
    const other = await newUser();
    const theirs = await readyDeck(other);
    const account = await fullAccount();
    const { user, deck, live } = account;
    const phone = await connect(live.code, 'audience');
    await phone.next('snapshot');
    expect(await quotaDecks()).toHaveProperty(deck.id);
    expect((await traces(user)).length).toBeGreaterThan(5);

    expect(await done(user)).toBe(true);

    expect(await phone.closed()).toBe(CLOSE.notFound);
    await expectNothingLeft(account);
    expect(await read(`decks/${theirs.id}`)).not.toBeNull();
    expect(await deckOf(theirs.id).list()).toHaveLength(4);
    const state = await api(null, 'GET', `/api/j/${live.code}/state`);
    expect(state.status).toBe(410);
    // The invite went too, so the old sign-in starts from the waiting list.
    expect(await (await api(user, 'GET', '/api/me')).json()).toMatchObject({ status: 'waitlist' });
    expect(await done(user)).toBe(true);
    expect(await traces(user)).toEqual([]);
  });

  it('refuses an upload that arrives after its deck was erased', async () => {
    const user = await newUser();
    const deck = await readyDeck(user);
    expect(await done(user)).toBe(true);
    const data = webp('late').buffer;
    expect(await deckOf(deck.id).put({ n: 1, size: 1280, hash: 'a'.repeat(32), data })).toEqual({
      existed: false,
      retired: true,
    });
    expect(await deckOf(deck.id).list()).toEqual([]);
  });

  it('asks for the confirmation word and for a token', async () => {
    const user = await newUser();
    for (const body of [{}, { confirm: 'excluir' }, { confirm: 'EXCLUIR', uid: 'x' }, undefined]) {
      const response = await api(user, 'DELETE', '/api/me', body);
      expect(await errorCode(response)).toBe('invalid_input');
    }
    expect(await read(`users/${user.uid}`)).toMatchObject({ status: 'active' });
    const anonymous = await erase(null);
    expect(anonymous.status).toBe(401);
  });

  it('[T5] writes nothing for an account that was never admitted', async () => {
    const user = await newUser({ invited: false });
    const database = await dumpDatabase();
    const objects = await storedObjects();
    expect(await done(user)).toBe(true);
    expect(await dumpDatabase()).toEqual(database);
    expect(await storedObjects()).toEqual(objects);
  });

  it('answers 410 elsewhere after a deletion that stopped half way, and finishes later', async () => {
    const account = await fullAccount();
    const { user, deck } = account;
    vi.spyOn(DeckDO.prototype, 'retire').mockRejectedValueOnce(new Error('object is down'));

    expect((await erase(user)).status).toBe(500);
    expect(await read(`users/${user.uid}`)).toMatchObject({ status: 'deleting' });
    for (const [method, path, body] of [
      ['GET', '/api/me'],
      ['GET', '/api/decks'],
      ['POST', '/api/decks', { title: 'x', slideCount: 1 }],
      ['GET', `/api/decks/${deck.id}`],
      ['POST', '/api/rooms', { deckId: deck.id }],
    ] as const) {
      const response = await api(user, method, path, body);
      expect([path, response.status]).toEqual([path, 410]);
      expect(await errorCode(response)).toBe('account_deleting');
    }

    expect(await done(user)).toBe(true);
    await expectNothingLeft(account);
  });

  it('is finished by the daily cleanup when nobody calls again', async () => {
    const account = await fullAccount();
    vi.spyOn(DeckDO.prototype, 'retire').mockRejectedValueOnce(new Error('object is down'));
    expect((await erase(account.user)).status).toBe(500);

    const log = await runDailyCleanup(env);

    expect(log.removed.accounts).toBeGreaterThanOrEqual(1);
    await expectNothingLeft(account);
  });

  it('answers done false when it does not fit in one request, and carries on', async () => {
    const user = await newUser();
    const rooms = Array.from({ length: 70 }, (_, i) => ({
      kind: 'set' as const,
      path: `rooms/ABCD${user.uid}${i}`,
      data: { ownerUid: user.uid, code: 'ABCD', status: 'ended', createdAt: new Date() },
    }));
    await write(...rooms);

    expect(await done(user)).toBe(false);
    expect(await read(`users/${user.uid}`)).toMatchObject({ status: 'deleting' });
    expect(await done(user)).toBe(true);
    expect(await traces(user)).toEqual([]);
  });

  it('stays within the calls it was given', async () => {
    const { user } = await fullAccount();
    let calls = 0;
    for (let finished = false; !finished; calls += 1) {
      expect(calls).toBeLessThan(40);
      const db = createDb(env);
      finished = await eraseAccount(
        env,
        db,
        user.uid,
        new Budget({ items: 1, requests: 20 }, db.requests),
      );
      expect(db.requests()).toBeLessThanOrEqual(20);
    }
    expect(calls).toBeGreaterThan(3);
    expect(await traces(user)).toEqual([]);
  });

  it('keeps the block of a blocked account, and nothing else of it', async () => {
    const account = await fullAccount();
    const { user } = account;
    await write({ kind: 'update', path: `users/${user.uid}`, data: { status: 'blocked' } });

    expect(await done(user)).toBe(true);

    expect(await traces(user)).toEqual([`users/${user.uid}`]);
    expect(await read(`users/${user.uid}`)).toEqual({ status: 'blocked', rev: expect.any(Number) });
    expect(await (await api(user, 'GET', '/api/me')).json()).toMatchObject({ status: 'blocked' });
    expect(await done(user)).toBe(true);
    expect(await read(`users/${user.uid}`)).toMatchObject({ status: 'blocked' });
  });
});

describe('DELETE /api/decks/:id', () => {
  it('records the images as owed, so a failure does not orphan them', async () => {
    const user = await newUser();
    const deck = await readyDeck(user);
    vi.spyOn(DeckDO.prototype, 'retire').mockRejectedValueOnce(new Error('object is down'));

    expect((await api(user, 'DELETE', `/api/decks/${deck.id}`)).status).toBe(204);

    expect(await read(`decks/${deck.id}`)).toBeNull();
    expect(await read(`pendingPurges/${deck.id}`)).toMatchObject({ ownerUid: user.uid });
    expect(await deckOf(deck.id).list()).toHaveLength(4);

    await runDailyCleanup(env);

    expect(await read(`pendingPurges/${deck.id}`)).toBeNull();
    expect(await deckOf(deck.id).list()).toEqual([]);
    expect(await quotaDecks()).not.toHaveProperty(deck.id);
  });

  it('leaves no record when the images go at once', async () => {
    const user = await newUser();
    const deck = await readyDeck(user);
    expect((await api(user, 'DELETE', `/api/decks/${deck.id}`)).status).toBe(204);
    expect(await read(`pendingPurges/${deck.id}`)).toBeNull();
    expect(await deckOf(deck.id).list()).toEqual([]);
  });

  it('is cleared with the account when the images are still owed', async () => {
    const user = await newUser();
    const deck = await readyDeck(user);
    vi.spyOn(DeckDO.prototype, 'retire').mockRejectedValueOnce(new Error('object is down'));
    expect((await api(user, 'DELETE', `/api/decks/${deck.id}`)).status).toBe(204);

    expect(await done(user)).toBe(true);

    expect(await traces(user)).toEqual([]);
    expect(await deckOf(deck.id).list()).toEqual([]);
  });
});
