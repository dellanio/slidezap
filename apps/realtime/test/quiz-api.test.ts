/* The quiz of a presentation: registering it, taking it to a room and keeping its report. */
import { env } from 'cloudflare:workers';
import type {
  Deck,
  DeckDetailResponse,
  DeckListResponse,
  DeckQuizResponse,
  ReportResponse,
  RoomCreateResponse,
} from '@slidezap/protocol';
import { describe, expect, it, vi } from 'vitest';
import { roomStub } from '../src/room/open.js';
import { api, newUser, openApiRoom, read, readyDeck, type TestUser } from './account-helpers.js';
import { errorCode } from './helpers.js';
import {
  connect,
  connectDevice,
  join,
  pairCookie,
  pid,
  type TestRoom,
  type TestSocket,
} from './room-helpers.js';
import { quizMessages, ROUNDS } from './quiz-helpers.js';

const quizUrl = (deck: Deck) => `/api/decks/${deck.id}/quiz`;
const EMPTY = { enabled: false, podium: 3, rounds: [] };

async function getQuiz(user: TestUser, deck: Deck): Promise<DeckQuizResponse> {
  const response = await api(user, 'GET', quizUrl(deck));
  expect(response.status).toBe(200);
  return response.json<DeckQuizResponse>();
}

async function saveQuiz(user: TestUser, deck: Deck, enabled: boolean, rounds = ROUNDS) {
  const { rev } = await getQuiz(user, deck);
  const response = await api(user, 'PUT', quizUrl(deck), { rev, enabled, podium: 3, rounds });
  expect(response.status).toBe(200);
  return response.json<DeckQuizResponse>();
}

async function host(enabled: boolean, rounds = ROUNDS) {
  const user = await newUser();
  const deck = await readyDeck(user);
  await saveQuiz(user, deck, enabled, rounds);
  const opened: RoomCreateResponse = await openApiRoom(user, deck.id);
  const room: TestRoom = {
    roomId: opened.id,
    code: opened.code,
    stub: roomStub(env, opened.code),
  };
  return { user, deck, room };
}

async function send(socket: TestSocket, message: object): Promise<void> {
  socket.send(message);
  await socket.settle();
}

describe('registering a quiz', () => {
  it('starts off and empty, and is replaced whole with the revision of the deck', async () => {
    const user = await newUser();
    const deck = await readyDeck(user);
    expect(await getQuiz(user, deck)).toEqual({ quiz: EMPTY, rev: deck.rev });

    const quiz = { enabled: true, podium: 5 as const, rounds: ROUNDS };
    const response = await api(user, 'PUT', quizUrl(deck), { rev: deck.rev, ...quiz });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ quiz, rev: deck.rev + 1 });
    expect(await getQuiz(user, deck)).toEqual({ quiz, rev: deck.rev + 1 });
    expect(await read(`decks/${deck.id}/private/quiz`)).toEqual({ ...quiz, rev: 1 });

    const stale = await api(user, 'PUT', quizUrl(deck), { rev: deck.rev, ...quiz, rounds: [] });
    expect(stale.status).toBe(409);
    expect(await errorCode(stale)).toBe('conflict');
    expect((await getQuiz(user, deck)).quiz.rounds).toHaveLength(3);
  });

  it('refuses what the schema refuses', async () => {
    const user = await newUser();
    const deck = await readyDeck(user);
    const [round] = ROUNDS;
    for (const changes of [
      { rounds: [{ ...round, correct: 2 }] },
      { rounds: [{ ...round, options: ['one'] }] },
      { rounds: [{ ...round, options: ['same', 'same'] }] },
      { podium: 4 },
    ]) {
      const body = { rev: deck.rev, enabled: true, podium: 3, rounds: ROUNDS, ...changes };
      const response = await api(user, 'PUT', quizUrl(deck), body);
      expect(response.status).toBe(400);
    }
    expect(await read(`decks/${deck.id}/private/quiz`)).toBeNull();
  });

  it('keeps the right answers out of the deck and of the list', async () => {
    const user = await newUser();
    const deck = await readyDeck(user);
    await saveQuiz(user, deck, true);
    const detail = await api(user, 'GET', `/api/decks/${deck.id}`);
    const { links, notes } = await detail.clone().json<DeckDetailResponse>();
    expect([links, notes]).toEqual([[], {}]);
    expect(await detail.text()).not.toMatch(/quiz|ROUND-/);
    const list = await api(user, 'GET', '/api/decks');
    expect((await list.clone().json<DeckListResponse>()).decks).toHaveLength(1);
    expect(await list.text()).not.toContain('ROUND-');
  });

  it('is erased with the presentation and with the account', async () => {
    const user = await newUser();
    const first = await readyDeck(user);
    const second = await readyDeck(user);
    await saveQuiz(user, first, true);
    await saveQuiz(user, second, true);

    expect((await api(user, 'DELETE', `/api/decks/${first.id}`)).status).toBe(204);
    expect(await read(`decks/${first.id}/private/quiz`)).toBeNull();
    expect(await read(`decks/${second.id}/private/quiz`)).not.toBeNull();

    const erased = await api(user, 'DELETE', '/api/me', { confirm: 'EXCLUIR' });
    expect(await erased.json()).toEqual({ done: true });
    expect(await read(`decks/${second.id}/private/quiz`)).toBeNull();
  });
});

describe('a quiz taken to a room', () => {
  it.each([
    ['off in the presentation', false, ROUNDS],
    ['on without a question', true, []],
  ])('is not there when it is %s', async (_name, enabled, rounds) => {
    const { room } = await host(enabled, rounds);
    const remote = await connectDevice(room, 'remote');
    const screen = await connect(room.code, 'screen', {
      cookie: await pairCookie(room, 'screen'),
    });
    await screen.next('snapshot');
    const phone = await join(room.code, 1);
    await send(remote, { type: 'quizStart' });
    await send(phone, { type: 'quizJoin', nick: 'Ana' });
    await send(screen, { type: 'ready', cachedSlides: 2 });
    for (const socket of [remote, screen, phone]) {
      expect(JSON.stringify(socket.messages)).not.toContain('quiz');
    }
    const state = await api(null, 'GET', `/api/j/${room.code}/state`);
    expect(await state.text()).not.toContain('quiz');
  });

  it('offers it to the remote alone, and keeps the report without any participant', async () => {
    const { user, deck, room } = await host(true);
    // Changing the presentation afterwards does not reach the open room.
    await saveQuiz(user, deck, true, ROUNDS.slice(0, 1));

    const remote = await connectDevice(room, 'remote');
    const phone = await join(room.code, 1);
    await remote.settle();
    expect(quizMessages(remote)).toEqual([
      { type: 'quizStatus', phase: 'off', round: 0, rounds: 3 },
    ]);
    expect(quizMessages(phone)).toEqual([]);
    const state = await api(null, 'GET', `/api/j/${room.code}/state`);
    expect(await state.text()).not.toMatch(/quiz|ROUND-/);

    await send(remote, { type: 'quizStart' });
    await send(phone, { type: 'quizJoin', nick: 'Ana' });
    await send(remote, { type: 'quizNext' });
    await send(phone, { type: 'quizAnswer', round: 'r1', choice: 1 });
    await send(remote, { type: 'quizReveal' });
    expect((await api(user, 'POST', `/api/rooms/${room.roomId}/end`)).status).toBe(200);

    const stored = await vi.waitFor(async () => {
      const doc = await read(`rooms/${room.roomId}/report/full`);
      expect(doc).not.toBeNull();
      return doc;
    });
    const response = await api(user, 'GET', `/api/rooms/${room.roomId}/report`);
    const { full } = await response.json<ReportResponse>();
    expect(full?.quiz).toMatchObject({
      players: 1,
      podium: [{ place: 1, nick: 'Ana' }],
      rounds: [{ question: ROUNDS[0]?.question, correct: 1, counts: [0, 1] }],
    });
    expect(stored?.['quiz']).toEqual(full?.quiz);
    expect(JSON.stringify(stored)).not.toContain(pid(1));
  });
});
