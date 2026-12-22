/* A quiz on a controlled clock: the rounds, the three kinds of device and what they were told. */
import { runInDurableObject } from 'cloudflare:test';
import type { QuizDeck, QuizRound, RoomDeck, ServerMessage } from '@slidezap/protocol';
import { vi } from 'vitest';
import {
  connect,
  connectDevice,
  join,
  makeDeck,
  openTestRoom,
  pairCookie,
  type TestRoom,
  type TestSocket,
} from './room-helpers.js';

export const ROUNDS: QuizRound[] = [
  {
    id: 'r1',
    question: 'ROUND-ONE capital of Brazil?',
    options: ['Rio', 'Brasilia'],
    correct: 1,
    seconds: 20,
    basePoints: 100,
  },
  {
    id: 'r2',
    question: 'ROUND-TWO largest planet?',
    options: ['Mars', 'Venus', 'Jupiter'],
    correct: 2,
    seconds: 10,
    basePoints: 200,
  },
  {
    id: 'r3',
    question: 'ROUND-THREE first prime?',
    options: ['Two', 'One', 'Three', 'Five'],
    correct: 0,
    seconds: 30,
    basePoints: 1000,
  },
];

export const quizDeck = (quiz: Partial<QuizDeck> = {}): RoomDeck => ({
  ...makeDeck(),
  quiz: { enabled: true, podium: 3, rounds: ROUNDS, ...quiz },
});

/** `Date.now` of the whole isolate, a little ahead of the real one so alarms wait for the test. */
export function testClock() {
  let now = 0;
  let start = 0;
  return {
    /** Call before each test; `vi.restoreAllMocks()` after it. */
    install() {
      start = Math.ceil(Date.now() / 1000 + 60) * 1000;
      now = start;
      vi.spyOn(Date, 'now').mockImplementation(() => now);
    },
    /** Milliseconds since the start of the test. */
    at(ms: number) {
      now = start + ms;
    },
    now: () => now,
  };
}

export interface Table {
  room: TestRoom;
  remote: TestSocket;
  screen: TestSocket;
  screenCookie: string;
  phones: TestSocket[];
}

/** A room with its remote, its screen and phones that have said `hello`. */
export async function seat(phones = 3, deck: RoomDeck = quizDeck()): Promise<Table> {
  const room = await openTestRoom(deck);
  const remote = await connectDevice(room, 'remote');
  const screenCookie = await pairCookie(room, 'screen');
  const screen = await connect(room.code, 'screen', { cookie: screenCookie });
  await screen.next('snapshot');
  const audience: TestSocket[] = [];
  for (let n = 1; n <= phones; n += 1) audience.push(await join(room.code, n));
  return { room, remote, screen, screenCookie, phones: audience };
}

export const everyone = ({ remote, screen, phones }: Table) => [remote, screen, ...phones];

/** Sends and waits until the room has handled it and every socket has what came of it. */
export async function send(table: Table, socket: TestSocket, message: object): Promise<void> {
  socket.send(message);
  await socket.settle();
  const open = everyone(table).filter((other) => other !== socket && other.closeCode === null);
  await Promise.all(open.map((other) => other.settle()));
}

export const NICKS = ['Ana', 'Bia', 'Caio', 'Duda', 'Edu'];

/** Opens the lobby and gives every phone a nickname. */
export async function lobby(table: Table, nicks: string[] = NICKS): Promise<void> {
  await send(table, table.remote, { type: 'quizStart' });
  for (const [i, phone] of table.phones.entries()) {
    await send(table, phone, { type: 'quizJoin', nick: nicks[i] ?? `Player ${i + 1}` });
  }
}

export const answer = (table: Table, phone: number, round: string, choice: number) =>
  send(table, table.phones[phone] as TestSocket, { type: 'quizAnswer', round, choice });

export const remote = (table: Table, type: 'quizNext' | 'quizReveal' | 'quizEnd') =>
  send(table, table.remote, { type });

/** The quiz messages among those received from position `from`. */
export function quizMessages(socket: TestSocket, from = 0) {
  return socket.messages.slice(from).filter((message) => message.type.startsWith('quiz'));
}

export function last<T extends ServerMessage['type']>(socket: TestSocket, type: T) {
  return socket.of(type).at(-1);
}

export function rows<T extends Record<string, SqlStorageValue>>(room: TestRoom, query: string) {
  return runInDurableObject(room.stub, (_room, state) =>
    state.storage.sql.exec<T>(query).toArray(),
  );
}

export async function deadline(room: TestRoom): Promise<number | undefined> {
  const [row] = await rows<{ due_at: number }>(
    room,
    "SELECT due_at FROM timers WHERE kind = 'quiz'",
  );
  return row?.due_at;
}
