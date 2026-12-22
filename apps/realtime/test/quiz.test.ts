/* The quiz of a live room: what each role is told, and when. */
import { evictDurableObject, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { LIMITS, QUIZ_LIMITS } from '@slidezap/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { call } from './helpers.js';
import {
  connect,
  connectDevice,
  join,
  makeDeck,
  nextBatch,
  openTestRoom,
  pid,
  postJson,
  value,
  type TestSocket,
} from './room-helpers.js';
import {
  answer,
  deadline,
  everyone,
  last,
  lobby,
  NICKS,
  quizDeck,
  quizMessages,
  remote,
  ROUNDS,
  rows,
  seat,
  send,
  testClock,
  type Table,
} from './quiz-helpers.js';

const clock = testClock();
beforeEach(() => clock.install());
afterEach(() => {
  vi.restoreAllMocks();
});

const status = (socket: TestSocket) => last(socket, 'quizStatus');
const me = (socket: TestSocket) => last(socket, 'quizStanding')?.me;

/** What could give the right answer or the new points away. */
const SECRET = /"(correct|points|counts)"/;
const told = (table: Table, marks: number[]) =>
  everyone(table).flatMap((socket, i) => socket.messages.slice(marks[i] ?? 0));
const marks = (table: Table) => everyone(table).map((socket) => socket.messages.length);

async function publicState(code: string): Promise<string> {
  const response = await call(`/api/j/${code}/state?pid=${pid(900)}`);
  expect(response.status).toBe(200);
  return response.text();
}

describe('a quiz from the lobby to the podium', () => {
  it('plays three rounds with a screen, a remote and three phones', async () => {
    const table = await seat(3);
    const { phones, screen } = table;
    const [ana, bia, caio] = phones as [TestSocket, TestSocket, TestSocket];
    // Only the remote hears that there is a quiz to start.
    expect(quizMessages(table.remote)).toEqual([
      { type: 'quizStatus', phase: 'off', round: 0, rounds: 3 },
    ]);
    for (const socket of [screen, ...phones]) expect(quizMessages(socket)).toEqual([]);

    await lobby(table);
    await nextBatch();
    expect(status(screen)).toEqual({ type: 'quizStatus', phase: 'lobby', round: 0, rounds: 3 });
    expect(status(table.remote)).toMatchObject({ phase: 'lobby', players: 3, answers: 0 });
    expect(me(ana)).toEqual({ nick: 'Ana', score: 0, place: null });

    // Round 1: 20 s, base 100.
    await remote(table, 'quizNext');
    for (const socket of everyone(table)) {
      expect(last(socket, 'quizRound')).toEqual({
        type: 'quizRound',
        id: 'r1',
        question: ROUNDS[0]?.question,
        options: ['Rio', 'Brasilia'],
        seconds: 20,
        remainingMs: 20_000,
        now: clock.now(),
        paused: false,
      });
    }
    clock.at(5_000);
    await answer(table, 0, 'r1', 1);
    clock.at(10_000);
    await answer(table, 1, 'r1', 1);
    await answer(table, 2, 'r1', 0);
    await nextBatch();
    expect(status(table.remote)).toMatchObject({ phase: 'question', players: 3, answers: 3 });
    expect(status(screen)).not.toHaveProperty('answers');
    expect(status(ana)).not.toHaveProperty('players');
    expect(last(ana, 'quizRound')?.mine).toBe(1);
    expect(last(screen, 'quizRound')).not.toHaveProperty('mine');

    await remote(table, 'quizReveal');
    expect(last(screen, 'quizReveal')).toEqual({
      type: 'quizReveal',
      id: 'r1',
      question: ROUNDS[0]?.question,
      options: ['Rio', 'Brasilia'],
      correct: 1,
      counts: [1, 2],
    });
    expect(last(ana, 'quizReveal')?.mine).toEqual({ choice: 1, points: 138 });
    expect(last(bia, 'quizReveal')?.mine).toEqual({ choice: 1, points: 125 });
    expect(last(caio, 'quizReveal')?.mine).toEqual({ choice: 0, points: 0 });
    const top = [
      { place: 1, nick: 'Ana', score: 138 },
      { place: 2, nick: 'Bia', score: 125 },
    ];
    expect(last(screen, 'quizStanding')).toEqual({ type: 'quizStanding', top });
    expect(last(table.remote, 'quizStanding')).toEqual({ type: 'quizStanding', top });
    expect(me(caio)).toEqual({ nick: 'Caio', score: 0, place: 3 });
    expect(last(ana, 'quizStanding')).not.toHaveProperty('top');

    // Round 2: 10 s, base 200.
    clock.at(60_000);
    await remote(table, 'quizNext');
    expect(status(screen)).toMatchObject({ phase: 'question', round: 2 });
    clock.at(65_000);
    await answer(table, 2, 'r2', 2);
    await remote(table, 'quizReveal');
    expect(me(caio)).toEqual({ nick: 'Caio', score: 250, place: 1 });
    expect(me(ana)).toEqual({ nick: 'Ana', score: 138, place: 2 });
    expect(last(ana, 'quizReveal')?.mine).toEqual({ choice: null, points: 0 });

    // Round 3: 30 s, base 1000.
    clock.at(100_000);
    await remote(table, 'quizNext');
    await answer(table, 0, 'r3', 0);
    await answer(table, 1, 'r3', 1);
    await remote(table, 'quizReveal');
    expect(me(ana)).toEqual({ nick: 'Ana', score: 1638, place: 1 });

    await remote(table, 'quizNext');
    const places = [
      { place: 1, nick: 'Ana', score: 1638 },
      { place: 2, nick: 'Caio', score: 250 },
      { place: 3, nick: 'Bia', score: 125 },
    ];
    expect(last(screen, 'quizPodium')).toEqual({ type: 'quizPodium', places });
    expect(last(table.remote, 'quizPodium')).toEqual({ type: 'quizPodium', places });
    expect(last(bia, 'quizPodium')).toEqual({
      type: 'quizPodium',
      places,
      me: { nick: 'Bia', score: 125, place: 3 },
    });
    expect(status(screen)).toMatchObject({ phase: 'podium', round: 3, rounds: 3 });

    // From the podium there is only the way out.
    await remote(table, 'quizNext');
    expect(status(screen)).toMatchObject({ phase: 'podium' });
    await remote(table, 'quizEnd');
    for (const socket of [screen, ...phones]) {
      expect(status(socket)).toEqual({ type: 'quizStatus', phase: 'off', round: 0, rounds: 3 });
    }
  });

  it('never tells anyone the right answer or a new score before the reveal', async () => {
    const table = await seat(3);
    const { room } = table;
    await lobby(table);
    const seen: string[] = [JSON.stringify(told(table, []))];

    for (const [i, round] of ROUNDS.entries()) {
      const before = marks(table);
      const scores = table.phones.map((phone) => me(phone)?.score);
      clock.at(i * 100_000);
      await remote(table, 'quizNext');
      await answer(table, 0, round.id, round.correct);
      await answer(table, 0, round.id, 0);
      await answer(table, 1, round.id, 0);
      // Late arrivals, resyncs and the pause see no more than the others.
      const late = await join(room.code, 100 + i);
      late.send({ type: 'quizJoin', nick: `Late ${i}` });
      await late.settle();
      const screen = await connectDevice(room, 'screen');
      screen.send({ type: 'ready', cachedSlides: 0 });
      await screen.settle();
      table.screen = screen;
      before[1] = 0;
      await send(table, table.remote, { type: 'sync' });
      await send(table, table.phones[1] as TestSocket, { type: 'sync' });
      await send(table, table.remote, { type: 'quizPause', on: true });
      await send(table, table.remote, { type: 'quizPause', on: false });
      clock.at(i * 100_000 + round.seconds * 1000);
      await runDurableObjectAlarm(room.stub);
      await nextBatch();
      expect(status(table.remote)).toMatchObject({ phase: 'closed' });

      const frames = [...told(table, before), ...late.messages];
      const text = JSON.stringify(frames) + (await publicState(room.code));
      expect(text).not.toMatch(SECRET);
      // Nothing of a later round goes out early, to any role.
      for (const next of ROUNDS.slice(i + 1)) expect(text).not.toContain(next.question);
      // The scores are still those of the last reveal.
      expect(table.phones.map((phone) => me(phone)?.score)).toEqual(scores);
      expect(frames.filter((frame) => frame.type === 'quizReveal')).toEqual([]);
      seen.push(text);

      await remote(table, 'quizReveal');
      expect(last(table.phones[0] as TestSocket, 'quizReveal')?.correct).toBe(round.correct);
      late.ws.close(1000);
    }
    // The phones' own HTTP answers carry no quiz at all.
    expect(seen.join('')).not.toContain('"quiz":');
    expect(await publicState(room.code)).not.toContain('quiz');
  });
});

describe('the clock of a question', () => {
  it('closes it by the alarm, with nobody connected', async () => {
    const table = await seat(1);
    const { room } = table;
    await lobby(table);
    await remote(table, 'quizNext');
    expect(await deadline(room)).toBe(clock.now() + 20_000);
    for (const socket of everyone(table)) socket.ws.close(1000);

    // An alarm that comes early changes nothing and waits again.
    clock.at(19_000);
    await runDurableObjectAlarm(room.stub);
    expect(await rows(room, 'SELECT json FROM quiz_state')).toEqual([
      { json: expect.stringContaining('"phase":"question"') },
    ]);

    clock.at(20_000);
    expect(await runDurableObjectAlarm(room.stub)).toBe(true);
    expect(await deadline(room)).toBeUndefined();
    expect(await rows(room, 'SELECT json FROM quiz_state')).toEqual([
      { json: expect.stringContaining('"phase":"closed"') },
    ]);

    const phone = await join(room.code, 1);
    expect(status(phone)).toMatchObject({ phase: 'closed', round: 1 });
    expect(last(phone, 'quizRound')).toMatchObject({ remainingMs: 0, paused: false });
    expect(phone.of('quizReveal')).toEqual([]);
  });

  it('tells everyone when the alarm closes it', async () => {
    const table = await seat(2);
    await lobby(table);
    await remote(table, 'quizNext');
    clock.at(20_000);
    await runDurableObjectAlarm(table.room.stub);
    await Promise.all(everyone(table).map((socket) => socket.settle()));
    for (const socket of everyone(table)) {
      expect(status(socket)).toMatchObject({ phase: 'closed' });
      expect(last(socket, 'quizRound')?.remainingMs).toBe(0);
    }
  });

  it('keeps the time left while paused', async () => {
    const table = await seat(2);
    const { room, phones } = table;
    await lobby(table);
    await remote(table, 'quizNext');
    clock.at(5_000);
    await send(table, table.remote, { type: 'quizPause', on: true });
    expect(await deadline(room)).toBeUndefined();
    for (const socket of everyone(table)) {
      expect(status(socket)).toMatchObject({ phase: 'paused' });
      expect(last(socket, 'quizRound')).toMatchObject({ paused: true, remainingMs: 15_000 });
    }

    clock.at(100_000);
    await answer(table, 0, 'r1', 1);
    expect(await rows(room, 'SELECT * FROM quiz_answers')).toEqual([]);
    await send(table, table.remote, { type: 'quizPause', on: false });
    expect(await deadline(room)).toBe(clock.now() + 15_000);
    expect(last(phones[0] as TestSocket, 'quizRound')).toMatchObject({
      paused: false,
      remainingMs: 15_000,
    });

    // 10 of the 20 seconds are left: the pause counts for nothing.
    clock.at(105_000);
    await answer(table, 0, 'r1', 1);
    await remote(table, 'quizReveal');
    expect(last(phones[0] as TestSocket, 'quizReveal')?.mine).toEqual({ choice: 1, points: 125 });
    expect(await rows(room, 'SELECT ms FROM quiz_answers')).toEqual([{ ms: 10_000 }]);
  });
});

describe('answers', () => {
  it('keeps the first one: sending again neither changes nor adds', async () => {
    const table = await seat(1);
    const [phone] = table.phones as [TestSocket];
    await lobby(table);
    await remote(table, 'quizNext');
    clock.at(2_000);
    await answer(table, 0, 'r1', 0);
    clock.at(3_000);
    await answer(table, 0, 'r1', 1);
    await answer(table, 0, 'r1', 1);
    expect(last(phone, 'quizRound')).toMatchObject({ mine: 0, remainingMs: 17_000 });
    await nextBatch();
    expect(status(table.remote)).toMatchObject({ answers: 1 });
    await remote(table, 'quizReveal');
    expect(last(phone, 'quizReveal')).toMatchObject({
      counts: [1, 0],
      mine: { choice: 0, points: 0 },
    });
  });

  it('refuses one that arrives after the deadline, before any alarm', async () => {
    const table = await seat(1);
    const [phone] = table.phones as [TestSocket];
    await lobby(table);
    await remote(table, 'quizNext');
    clock.at(20_001);
    await answer(table, 0, 'r1', 1);
    expect(await rows(table.room, 'SELECT * FROM quiz_answers')).toEqual([]);
    expect(status(phone)).toMatchObject({ phase: 'closed' });
    expect(last(phone, 'quizRound')).not.toHaveProperty('mine');
    expect(await deadline(table.room)).toBeUndefined();
  });

  it('ignores another round, an option that is not there and whoever has no nickname', async () => {
    const table = await seat(2);
    await send(table, table.remote, { type: 'quizStart' });
    await send(table, table.phones[0] as TestSocket, { type: 'quizJoin', nick: 'Ana' });
    await answer(table, 0, 'r1', 1);
    await remote(table, 'quizNext');
    await answer(table, 0, 'r2', 1);
    await answer(table, 0, 'r1', 2);
    await answer(table, 1, 'r1', 1);
    const anonymous = await connect(table.room.code, 'audience');
    anonymous.send({ type: 'quizJoin', nick: 'Ghost' });
    anonymous.send({ type: 'quizAnswer', round: 'r1', choice: 1 });
    await anonymous.settle();
    expect(await rows(table.room, 'SELECT * FROM quiz_answers')).toEqual([]);
    expect(await rows(table.room, 'SELECT nick FROM quiz_players')).toEqual([{ nick: 'Ana' }]);
    expect(quizMessages(anonymous)).toEqual([]);
  });

  it('lets whoever joins in the middle play the current round and the next ones', async () => {
    const table = await seat(1);
    await lobby(table);
    await remote(table, 'quizNext');
    clock.at(10_000);
    const late = await join(table.room.code, 2);
    expect(last(late, 'quizRound')).toMatchObject({ id: 'r1', remainingMs: 10_000 });
    table.phones.push(late);
    await send(table, late, { type: 'quizJoin', nick: 'Bia' });
    await answer(table, 1, 'r1', 1);
    await remote(table, 'quizReveal');
    expect(me(late)).toEqual({ nick: 'Bia', score: 125, place: 1 });
  });
});

describe('nicknames in a room', () => {
  it('are unique without case and accents, one per device, and do not change', async () => {
    const table = await seat(3);
    const [first, second, third] = table.phones as [TestSocket, TestSocket, TestSocket];
    await send(table, table.remote, { type: 'quizStart' });
    await send(table, first, { type: 'quizJoin', nick: 'João' });
    await send(table, second, { type: 'quizJoin', nick: ' JOAO ' });
    expect(last(second, 'quizRefused')).toEqual({ type: 'quizRefused', reason: 'taken' });
    await send(table, second, { type: 'quizJoin', nick: 'x'.repeat(200) });
    expect(last(second, 'quizRefused')?.reason).toBe('invalid');
    await send(table, second, { type: 'quizJoin', nick: 'P0rra' });
    expect(last(second, 'quizRefused')?.reason).toBe('blocked');
    expect(me(second)).toBeUndefined();

    await send(table, first, { type: 'quizJoin', nick: 'Outro' });
    expect(me(first)).toEqual({ nick: 'João', score: 0, place: null });
    expect(first.of('quizRefused')).toEqual([]);
    expect(quizMessages(third).map((message) => message.type)).toEqual(['quizStatus']);
    expect(await rows(table.room, 'SELECT nick FROM quiz_players')).toEqual([{ nick: 'João' }]);
  });

  it('are not taken before the lobby or at the podium', async () => {
    const table = await seat(1, quizDeck({ rounds: ROUNDS.slice(0, 1) }));
    const [phone] = table.phones as [TestSocket];
    await send(table, phone, { type: 'quizJoin', nick: 'Ana' });
    expect(quizMessages(phone)).toEqual([]);
    await send(table, table.remote, { type: 'quizStart' });
    await remote(table, 'quizNext');
    await remote(table, 'quizReveal');
    await remote(table, 'quizNext');
    await send(table, phone, { type: 'quizJoin', nick: 'Ana' });
    expect(await rows(table.room, 'SELECT * FROM quiz_players')).toEqual([]);
    expect(last(phone, 'quizPodium')).toEqual({ type: 'quizPodium', places: [] });
  });
});

describe('ranking', () => {
  it('shares a place between equal scores, and skips the next one', async () => {
    const table = await seat(5, quizDeck({ podium: 1 }));
    await lobby(table);
    await remote(table, 'quizNext');
    clock.at(4_000);
    await answer(table, 0, 'r1', 1);
    await answer(table, 1, 'r1', 1);
    clock.at(8_000);
    await answer(table, 2, 'r1', 1);
    await remote(table, 'quizReveal');

    expect(last(table.screen, 'quizStanding')?.top).toEqual([
      { place: 1, nick: 'Ana', score: 140 },
      { place: 1, nick: 'Bia', score: 140 },
      { place: 3, nick: 'Caio', score: 130 },
    ]);
    expect(table.phones.map((phone) => me(phone)?.place)).toEqual([1, 1, 3, 4, 4]);

    for (const type of ['quizNext', 'quizReveal', 'quizNext', 'quizReveal', 'quizNext'] as const) {
      await remote(table, type);
    }
    // A podium of one still has both of the tied.
    expect(last(table.screen, 'quizPodium')?.places.map((place) => place.nick)).toEqual([
      'Ana',
      'Bia',
    ]);
  });

  it(`shows at most ${QUIZ_LIMITS.top} lines`, async () => {
    const table = await seat(7);
    await lobby(table);
    await remote(table, 'quizNext');
    for (let phone = 0; phone < 7; phone += 1) await answer(table, phone, 'r1', 1);
    await remote(table, 'quizReveal');
    expect(last(table.screen, 'quizStanding')?.top).toHaveLength(QUIZ_LIMITS.top);
  });
});

describe('hibernation and reconnection', () => {
  it('carries a round through the instance being discarded', async () => {
    const table = await seat(2);
    const { room, phones } = table;
    await lobby(table);
    await remote(table, 'quizNext');
    clock.at(5_000);
    await answer(table, 0, 'r1', 1);
    await evictDurableObject(room.stub);

    clock.at(10_000);
    await answer(table, 0, 'r1', 0);
    await answer(table, 1, 'r1', 1);
    expect(last(phones[0] as TestSocket, 'quizRound')?.mine).toBe(1);
    await evictDurableObject(room.stub);

    clock.at(20_000);
    expect(await runDurableObjectAlarm(room.stub)).toBe(true);
    await Promise.all(everyone(table).map((socket) => socket.settle()));
    expect(status(table.screen)).toMatchObject({ phase: 'closed' });
    await evictDurableObject(room.stub);
    await remote(table, 'quizReveal');
    expect(last(table.screen, 'quizReveal')?.counts).toEqual([0, 2]);
    expect(phones.map((phone) => me(phone)?.score)).toEqual([138, 125]);
  });

  it('sends the whole phase again after hello, ready, sync and a new connection', async () => {
    const table = await seat(2);
    const { room } = table;
    await lobby(table);
    await remote(table, 'quizNext');
    clock.at(5_000);
    await answer(table, 0, 'r1', 1);
    // The count of answers goes to the remote with the next batch: let it pass.
    await nextBatch();

    const messagesAfter = async (socket: TestSocket, message: object) => {
      const from = socket.messages.length;
      socket.send(message);
      await socket.settle();
      return quizMessages(socket, from);
    };

    const phone = await join(room.code, 1);
    const inQuestion = quizMessages(phone);
    expect(inQuestion).toEqual([
      { type: 'quizStatus', phase: 'question', round: 1, rounds: 3 },
      { type: 'quizStanding', me: { nick: 'Ana', score: 0, place: null } },
      expect.objectContaining({ type: 'quizRound', remainingMs: 15_000, mine: 1 }),
    ]);
    expect(await messagesAfter(phone, { type: 'sync' })).toEqual(inQuestion);
    expect(await messagesAfter(table.screen, { type: 'ready', cachedSlides: 0 })).toEqual([
      { type: 'quizStatus', phase: 'question', round: 1, rounds: 3 },
      expect.objectContaining({ type: 'quizRound', remainingMs: 15_000 }),
    ]);
    expect(await messagesAfter(table.remote, { type: 'sync' })).toEqual([
      { type: 'quizStatus', phase: 'question', round: 1, rounds: 3, players: 2, answers: 1 },
      expect.objectContaining({ type: 'quizRound', remainingMs: 15_000 }),
    ]);

    await remote(table, 'quizReveal');
    const back = await join(room.code, 1);
    expect(quizMessages(back)).toEqual([
      { type: 'quizStatus', phase: 'revealed', round: 1, rounds: 3 },
      expect.objectContaining({ type: 'quizReveal', mine: { choice: 1, points: 138 } }),
      { type: 'quizStanding', me: { nick: 'Ana', score: 138, place: 1 } },
    ]);
    const screen = await connectDevice(room, 'screen');
    await screen.settle();
    expect(quizMessages(screen).map((message) => message.type)).toEqual([
      'quizStatus',
      'quizReveal',
      'quizStanding',
    ]);
    const spectator = await join(room.code, 50);
    expect(quizMessages(spectator).map((message) => message.type)).toEqual([
      'quizStatus',
      'quizReveal',
    ]);

    table.screen = screen;
    for (const type of ['quizNext', 'quizReveal', 'quizNext', 'quizReveal', 'quizNext'] as const) {
      await remote(table, type);
    }
    expect(quizMessages(await join(room.code, 1))).toEqual([
      { type: 'quizStatus', phase: 'podium', round: 3, rounds: 3 },
      {
        type: 'quizPodium',
        places: [{ place: 1, nick: 'Ana', score: 138 }],
        me: { nick: 'Ana', score: 138, place: 1 },
      },
    ]);
  });
});

describe('a device that was away when the quiz ended', () => {
  const over = { type: 'quizStatus', phase: 'off', round: 0, rounds: 3 };

  it('is told so when it comes back, and hears nothing in a room where none ran', async () => {
    const table = await seat(1);
    const { room } = table;
    expect(quizMessages(await join(room.code, 40))).toEqual([]);

    await lobby(table);
    await remote(table, 'quizEnd');
    expect(quizMessages(await join(room.code, 1))).toEqual([over]);
    const screen = await connectDevice(room, 'screen');
    await screen.settle();
    expect(quizMessages(screen)).toEqual([over]);
  });

  it('is told so after the numbers are reset', async () => {
    const table = await seat(1);
    const { room } = table;
    await lobby(table);
    value(await room.stub.resetMetrics(room.roomId));
    expect(quizMessages(await join(room.code, 1))).toEqual([over]);
  });
});

describe('a room without a quiz', () => {
  it.each([
    ['no quiz', makeDeck()],
    ['an empty one left out of the copy', { ...makeDeck(), quiz: undefined }],
  ])('carries nothing of the module with %s', async (_name, deck) => {
    const table = await seat(1, deck);
    const [phone] = table.phones as [TestSocket];
    await send(table, table.remote, { type: 'quizStart' });
    await send(table, phone, { type: 'quizJoin', nick: 'Ana' });
    await send(table, phone, { type: 'quizAnswer', round: 'r1', choice: 0 });
    for (const type of ['quizNext', 'quizReveal', 'quizEnd'] as const) await remote(table, type);
    await send(table, table.screen, { type: 'ready', cachedSlides: 0 });
    await send(table, table.remote, { type: 'sync' });
    await send(table, phone, { type: 'sync' });
    await send(table, table.remote, { type: 'poll', open: true });

    for (const socket of everyone(table)) {
      expect(JSON.stringify(socket.messages)).not.toContain('quiz');
    }
    expect(await publicState(table.room.code)).not.toContain('quiz');
    expect(last(phone, 'delta')?.patch.poll).toMatchObject({ open: true });
    expect(await deadline(table.room)).toBeUndefined();
    expect(await rows(table.room, 'SELECT * FROM quiz_state')).toEqual([]);
    expect(await rows(table.room, 'SELECT * FROM quiz_players')).toEqual([]);
    expect(await rows(table.room, 'SELECT * FROM quiz_answers')).toEqual([]);
    value(await table.room.stub.end(table.room.roomId));
    expect(value(await table.room.stub.outcome(table.room.roomId))?.full).not.toHaveProperty(
      'quiz',
    );
  });
});

describe('quiz, slides and poll', () => {
  it('leaves the slide alone and never runs with a poll', async () => {
    const table = await seat(1);
    const [phone] = table.phones as [TestSocket];
    const poll = () => phone.of('delta').findLast((delta) => delta.patch.poll)?.patch.poll;

    await send(table, table.remote, { type: 'poll', open: true });
    await send(table, table.remote, { type: 'quizStart' });
    expect(status(table.remote)).toEqual({ type: 'quizStatus', phase: 'off', round: 0, rounds: 3 });
    expect(quizMessages(phone)).toEqual([]);

    await send(table, table.remote, { type: 'poll', open: false });
    await send(table, table.remote, { type: 'quizStart' });
    expect(status(phone)).toMatchObject({ phase: 'lobby' });

    const statuses = table.remote.of('quizStatus').length;
    await send(table, table.remote, { type: 'poll', open: true });
    // The remote is told where the quiz stands, and no poll opens.
    expect(table.remote.of('quizStatus')).toHaveLength(statuses + 1);
    expect(status(table.remote)).toMatchObject({ phase: 'lobby' });
    await nextBatch();
    expect(poll()).toMatchObject({ id: 1, open: false });

    await send(table, table.remote, { type: 'nav', dir: 'next' });
    await nextBatch();
    expect(last(phone, 'delta')?.patch.slide).toBe(2);
    await send(table, table.remote, { type: 'quizEnd' });
    await send(table, table.remote, { type: 'poll', open: true });
    await nextBatch();
    expect(poll()).toMatchObject({ id: 2, open: true });
  });
});

describe('leaving and starting over', () => {
  it('forgets a round left open and keeps the scores of the others', async () => {
    const table = await seat(1);
    const [phone] = table.phones as [TestSocket];
    await lobby(table);
    await remote(table, 'quizNext');
    await answer(table, 0, 'r1', 1);
    await remote(table, 'quizReveal');
    await remote(table, 'quizNext');
    await answer(table, 0, 'r2', 2);
    await remote(table, 'quizEnd');
    expect(await deadline(table.room)).toBeUndefined();

    await send(table, table.remote, { type: 'quizStart' });
    expect(me(phone)).toEqual({ nick: 'Ana', score: 150, place: 1 });
    await remote(table, 'quizNext');
    expect(last(phone, 'quizRound')).toMatchObject({ id: 'r2' });
    expect(last(phone, 'quizRound')).not.toHaveProperty('mine');
  });

  it('writes the report when the room ends in the middle', async () => {
    const table = await seat(3);
    const { room } = table;
    await lobby(table);
    await remote(table, 'quizNext');
    clock.at(2_000);
    await answer(table, 0, 'r1', 1);
    clock.at(5_000);
    await answer(table, 1, 'r1', 0);
    await remote(table, 'quizReveal');
    clock.at(10_000);
    await remote(table, 'quizNext');
    clock.at(11_000);
    await answer(table, 2, 'r2', 2);
    value(await room.stub.end(room.roomId));

    const full = value(await room.stub.outcome(room.roomId))?.full;
    // The open round did not count: neither its answer nor its points.
    expect(full?.quiz).toEqual({
      players: 3,
      podium: [{ place: 1, nick: 'Ana', score: 145 }],
      rounds: [
        {
          question: ROUNDS[0]?.question,
          options: ['Rio', 'Brasilia'],
          correct: 1,
          counts: [1, 1],
          medianSeconds: 3.5,
        },
      ],
    });
    for (let n = 1; n <= 3; n += 1) expect(JSON.stringify(full)).not.toContain(pid(n));
    expect(await deadline(room)).toBeUndefined();
  });

  it('counts a round whose time was up when the room ended', async () => {
    const table = await seat(1);
    await lobby(table);
    await remote(table, 'quizNext');
    await answer(table, 0, 'r1', 1);
    // The deadline passed and the alarm has not run.
    clock.at(30_000);
    value(await table.room.stub.end(table.room.roomId));
    const full = value(await table.room.stub.outcome(table.room.roomId))?.full;
    expect(full?.quiz?.rounds).toHaveLength(1);
    expect(full?.quiz?.podium).toEqual([{ place: 1, nick: 'Ana', score: 150 }]);
  });

  it('leaves the quiz out of the report when nobody played', async () => {
    const table = await seat(1);
    await send(table, table.remote, { type: 'quizStart' });
    value(await table.room.stub.end(table.room.roomId));
    const outcome = value(await table.room.stub.outcome(table.room.roomId));
    expect(outcome?.full).not.toHaveProperty('quiz');
  });

  it('goes back to the start when the numbers are reset', async () => {
    const table = await seat(2);
    const { room, phones } = table;
    await lobby(table);
    await remote(table, 'quizNext');
    await answer(table, 0, 'r1', 1);

    value(await room.stub.resetMetrics(room.roomId));
    await Promise.all(everyone(table).map((socket) => socket.settle()));
    for (const socket of everyone(table)) {
      expect(status(socket)).toEqual({ type: 'quizStatus', phase: 'off', round: 0, rounds: 3 });
    }
    expect(await rows(room, 'SELECT * FROM quiz_players')).toEqual([]);
    expect(await rows(room, 'SELECT * FROM quiz_answers')).toEqual([]);
    await send(table, table.remote, { type: 'quizStart' });
    expect(status(table.remote)).toMatchObject({ phase: 'lobby', players: 0 });
    // The nickname is free again, and the first round is asked again.
    await send(table, phones[1] as TestSocket, { type: 'quizJoin', nick: NICKS[0] });
    await remote(table, 'quizNext');
    expect(last(phones[0] as TestSocket, 'quizRound')?.id).toBe('r1');
    value(await room.stub.end(room.roomId));
    const full = value(await room.stub.outcome(room.roomId))?.full;
    expect(full?.quiz).toMatchObject({ players: 1, podium: [], rounds: [] });
  });

  /** Fills the quiz with devices that are not connected, before it starts. */
  const fill = (table: Table, answered: boolean) =>
    runInDurableObject(table.room.stub, (_room, { storage: { sql } }) => {
      for (let i = 0; i < 2 * LIMITS.audiencePerRoom; i += 1) {
        sql.exec(
          'INSERT INTO quiz_players (pid, nick, nick_key, score) VALUES (?, ?, ?, 0)',
          `gone-${i}`,
          `Gone ${i}`,
          `gone ${i}`,
        );
        if (answered) {
          sql.exec(
            'INSERT INTO quiz_answers (round_id, pid, choice, at, ms, points) VALUES (?, ?, 0, 0, 0, 0)',
            'r0',
            `gone-${i}`,
          );
        }
      }
    });

  it('says that it is full to whoever does not fit', async () => {
    const table = await seat(1);
    const [phone] = table.phones as [TestSocket];
    await fill(table, true);
    await send(table, table.remote, { type: 'quizStart' });
    await send(table, phone, { type: 'quizJoin', nick: 'Ana' });
    expect(last(phone, 'quizRefused')).toEqual({ type: 'quizRefused', reason: 'full' });
    expect(me(phone)).toBeUndefined();
  });

  it('gives the place of someone who left without answering to whoever arrives', async () => {
    const table = await seat(2);
    const [ana, bia] = table.phones as [TestSocket, TestSocket];
    await fill(table, false);
    await send(table, table.remote, { type: 'quizStart' });
    await send(table, ana, { type: 'quizJoin', nick: 'Ana' });
    await send(table, bia, { type: 'quizJoin', nick: 'Bia' });
    expect(me(ana)).toMatchObject({ nick: 'Ana' });
    expect(me(bia)).toMatchObject({ nick: 'Bia' });
    expect(await rows(table.room, 'SELECT pid FROM quiz_players')).toHaveLength(
      2 * LIMITS.audiencePerRoom,
    );
  });

  it('reads no player or answer again for a phone that keeps asking', async () => {
    const table = await seat(1);
    const [phone] = table.phones as [TestSocket];
    await lobby(table);
    await remote(table, 'quizNext');
    await answer(table, 0, 'r1', 1);
    await remote(table, 'quizReveal');
    const queries: string[] = [];
    await runInDurableObject(table.room.stub, (_room, { storage: { sql } }) => {
      const exec = sql.exec.bind(sql);
      vi.spyOn(sql, 'exec').mockImplementation((query: string, ...bindings: unknown[]) => {
        queries.push(query);
        return exec(query, ...bindings) as never;
      });
    });
    for (let i = 0; i < 5; i += 1) await send(table, phone, { type: 'sync' });
    await send(table, phone, { type: 'quizJoin', nick: 'Outra' });
    expect(queries.filter((query) => /quiz_(players|answers)/.test(query))).toEqual([]);
  });

  it('does not let a device on the HTTP fallback play', async () => {
    const table = await seat(0);
    await send(table, table.remote, { type: 'quizStart' });
    const body = await publicState(table.room.code);
    expect(body).not.toContain('quiz');
    const react = await postJson(`/api/j/${table.room.code}/react`, {
      pid: pid(900),
      kind: 'clap',
      count: 1,
    });
    expect(react.status).toBe(204);
    await nextBatch();
    expect(status(table.remote)).toMatchObject({ phase: 'lobby', players: 0 });
  });
});

describe('a full room', () => {
  const PHONES = LIMITS.audiencePerRoom;

  interface Entry {
    query: string;
    cursor: SqlStorageCursor<Record<string, SqlStorageValue>>;
  }

  it('writes one row per answer and reads a phase change with a few queries', async () => {
    const room = await openTestRoom(quizDeck());
    const host = await connectDevice(room, 'remote');
    const phones: TestSocket[] = [];
    for (let from = 0; from < PHONES; from += 50) {
      const batch = Array.from({ length: 50 }, (_, i) => join(room.code, from + i + 1));
      phones.push(...(await Promise.all(batch)));
    }
    const settle = () => Promise.all([host, ...phones].map((socket) => socket.settle()));
    host.send({ type: 'quizStart' });
    await host.settle();
    phones.forEach((phone, i) => phone.send({ type: 'quizJoin', nick: `Player ${i + 1}` }));
    await settle();

    const log: Entry[] = [];
    await runInDurableObject(room.stub, (_room, state) => {
      const { sql } = state.storage;
      const exec = sql.exec.bind(sql);
      vi.spyOn(sql, 'exec').mockImplementation((query: string, ...bindings: unknown[]) => {
        const cursor = exec(query, ...bindings);
        log.push({ query, cursor });
        return cursor as never;
      });
    });
    const measure = async (act: () => Promise<unknown>) => {
      const from = log.length;
      await act();
      const entries = log.slice(from).filter(({ query }) => /quiz_/.test(query));
      const written = (table: string) =>
        entries
          .filter(({ query }) => query.includes(table))
          .reduce((total, { cursor }) => total + cursor.rowsWritten, 0);
      return { queries: entries.length, written };
    };

    const opening = await measure(async () => {
      host.send({ type: 'quizNext' });
      await settle();
    });
    const sent = host.of('quizStatus').length;
    const started = performance.now();
    const answering = await measure(async () => {
      phones.forEach((phone, i) =>
        phone.send({ type: 'quizAnswer', round: 'r1', choice: i % 3 === 0 ? 0 : 1 }),
      );
      await settle();
    });
    const batches = Math.ceil((performance.now() - started) / LIMITS.flushMs) + 1;
    await nextBatch();
    const reveal = await measure(async () => {
      host.send({ type: 'quizReveal' });
      await settle();
    });

    // The same however many phones there are.
    expect(opening.queries).toBeLessThanOrEqual(8);
    expect(reveal.queries).toBeLessThanOrEqual(8);
    expect(answering.written('quiz_answers')).toBe(PHONES);
    expect(reveal.written('quiz_players')).toBe((PHONES * 2) / 3);
    expect(reveal.written('quiz_state')).toBe(1);
    // The head count reaches the remote in batches, not once per answer.
    const counts = host.of('quizStatus').length - sent - 1;
    expect(counts).toBeLessThanOrEqual(batches);
    expect(host.of('quizStatus').at(-2)?.answers).toBe(PHONES);
    expect(phones[1]?.of('quizStanding').at(-1)?.me).toMatchObject({ place: 1, score: 150 });
    expect(phones[0]?.of('quizStanding').at(-1)?.me).toMatchObject({
      place: (PHONES * 2) / 3 + 1,
      score: 0,
    });
  }, 120_000);
});
