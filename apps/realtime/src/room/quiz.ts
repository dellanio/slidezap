/*
 * The quiz of a live room. The state machine is in the protocol package; this one keeps players
 * and answers, sets the deadline of a question and tells each role what it may know.
 *
 * A room without a quiz (`deck.quiz` absent) reads and sends nothing here. No message carries the
 * right answer, the counts or a new score before the reveal. The points of a round are kept with
 * each answer and only reach the scores when the round is revealed or left after closing.
 *
 * Devices on the HTTP fallback do not play: the fallback has no route for it and is polled too
 * seldom for a countdown. They see the slides and the poll as before.
 */
import {
  initialQuiz,
  LIMITS,
  QUIZ_LIMITS,
  quizPoints,
  quizRemainingMs,
  quizStep,
  type QuizAudienceMessage,
  type QuizDeck,
  type QuizEvent,
  type QuizRemoteMessage,
  type QuizReport,
  type QuizRound,
  type QuizServerMessage,
  type QuizState,
  type Role,
  type RoomDeck,
} from '@slidezap/protocol';
import { buildQuizReport, countsOf, place, podiumOf } from './quizReport.js';
import { checkNick } from './quizNick.js';
import { QuizStore, type QuizPlayer } from './quizStore.js';
import type { Outbox } from './outbox.js';
import { attachmentOf, openSockets, send, type Attachment } from './sockets.js';
import type { RoomRecord, RoomStore } from './store.js';
import type { Timers } from './timers.js';

/** Twice a full room, for devices that came back with a new id. Past this, joins are refused. */
const PLAYERS_MAX = 2 * LIMITS.audiencePerRoom;

export interface QuizHost {
  readonly store: RoomStore;
  readonly timers: Timers;
  readonly outbox: Outbox;
  record(): RoomRecord | null;
  /** False for a device left out at a ceiling of the room. */
  counts(pid: string, now: number): boolean;
  deck(): RoomDeck;
}

export type QuizMessage = QuizAudienceMessage | QuizRemoteMessage;

export const isQuizMessage = (message: { type: string }): message is QuizMessage =>
  message.type.startsWith('quiz');

type Messages = (role: Role, pid: string | null) => QuizServerMessage[];

export class RoomQuiz {
  readonly #ctx: DurableObjectState;
  readonly #room: QuizHost;
  readonly #store: QuizStore;
  #state: QuizState | null = null;

  constructor(ctx: DurableObjectState, room: QuizHost) {
    this.#ctx = ctx;
    this.#room = room;
    this.#store = new QuizStore(ctx.storage.sql, (rows) => room.store.countRow(rows));
  }

  get #quiz(): QuizDeck | null {
    return this.#room.deck().quiz ?? null;
  }

  #load(): QuizState {
    this.#state ??= this.#store.state() ?? initialQuiz();
    return this.#state;
  }

  /** Drops what is held in memory. */
  forget(): void {
    this.#state = null;
    this.#store.forget();
  }

  // ------------------------------------------------------------ from the sockets

  async command(
    ws: WebSocket,
    { role, pid }: Attachment,
    message: QuizMessage,
    now: number,
  ): Promise<void> {
    if (!this.#quiz) return;
    switch (message.type) {
      case 'quizJoin':
        if (pid) await this.#join(ws, pid, message.nick, now);
        return;
      case 'quizAnswer':
        if (pid) await this.#answer(ws, pid, message.round, message.choice, now);
        return;
      case 'quizStart':
        // The quiz and the poll never run together. The status tells the remote it did not start.
        if (this.#room.record()?.state.poll?.open) return this.greet(ws, role, pid, now);
        return this.#step({ type: 'start' }, now);
      case 'quizPause':
        return this.#step({ type: 'pause', on: message.on }, now);
      case 'quizReveal':
        return this.#step({ type: 'reveal' }, now);
      case 'quizNext':
        return this.#step({ type: 'next' }, now);
      case 'quizEnd':
        return this.#step({ type: 'end' }, now);
    }
  }

  /** True when the message must be dropped: no poll opens while a quiz runs. */
  blocks(ws: WebSocket, message: { type: string; open?: boolean }, now: number): boolean {
    if (message.type !== 'poll' || !message.open) return false;
    if (!this.#quiz || this.#load().phase === 'off') return false;
    this.greet(ws, 'remote', null, now);
    return true;
  }

  /** After a message the room has handled: `hello`, `ready` and `sync` ask where things stand. */
  follow(ws: WebSocket, message: { type: string }, now: number): void {
    if (message.type !== 'hello' && message.type !== 'ready' && message.type !== 'sync') return;
    const { role, pid } = attachmentOf(ws);
    this.greet(ws, role, pid, now);
  }

  /** The whole current phase, to one socket. */
  greet(ws: WebSocket, role: Role, pid: string | null, now: number): void {
    const quiz = this.#quiz;
    if (!quiz) return;
    const state = this.#load();
    // Before the first start, only the remote is told that there is a quiz. Once one has run,
    // whoever was away when it ended has to hear that it did.
    if (state.phase === 'off' && role !== 'remote' && !this.#store.state()) return;
    const only = role === 'audience' ? (pid ?? '') : undefined;
    for (const message of this.#messages(quiz, state, now, only)(role, pid)) send(ws, message);
  }

  // ------------------------------------------------------------ time and the end of the room

  /** The deadline of a question. It runs with nobody connected. */
  async alarm(now: number): Promise<void> {
    if (!this.#quiz) return this.#room.timers.clear('quiz');
    await this.#step({ type: 'tick' }, now);
    if (this.#load().phase !== 'question') await this.#room.timers.clear('quiz');
  }

  /** The room is ending: the quiz closes and hands over its report. Nothing is sent. */
  finish(now: number): QuizReport | undefined {
    const quiz = this.#quiz;
    if (!quiz) return undefined;
    this.#apply(quiz, { type: 'end' }, now);
    this.#room.store.deleteTimer('quiz');
    return buildQuizReport(this.#store, quiz, this.#load().done);
  }

  /** After a rehearsal: no players, no answers, and back to before the start. */
  reset(): void {
    const quiz = this.#quiz;
    if (!quiz) return;
    const running = this.#load().phase !== 'off';
    const used = this.#store.state() !== null;
    this.#store.clear();
    this.#state = null;
    // Still a room where a quiz ran: a device that is away now learns later that it is over.
    if (used) this.#store.saveState(this.#load());
    if (!running) return;
    this.#ctx.waitUntil(this.#room.timers.clear('quiz'));
    this.#announce(quiz, this.#load(), Date.now());
  }

  // ------------------------------------------------------------ changes

  /** Moves the machine and writes what that changes. Null when nothing did. */
  #apply(quiz: QuizDeck, event: QuizEvent, now: number): QuizState | null {
    const before = this.#load();
    const { state, effects } = quizStep(before, event, quiz.rounds, now);
    if (state === before) return null;
    for (const effect of effects) {
      if (effect.type === 'score') this.#store.score(effect.round);
      else this.#store.discard(effect.round);
    }
    this.#store.saveState(state);
    this.#state = state;
    return state;
  }

  async #step(event: QuizEvent, now: number): Promise<void> {
    const quiz = this.#quiz;
    if (!quiz) return;
    const before = this.#load();
    const state = this.#apply(quiz, event, now);
    if (!state) return;
    this.#announce(quiz, state, now);
    if (state.deadline !== null) await this.#room.timers.set('quiz', state.deadline);
    else if (before.deadline !== null) await this.#room.timers.clear('quiz');
  }

  async #join(ws: WebSocket, pid: string, raw: string, now: number): Promise<void> {
    // A question whose time is up is closed before anything else is said about it.
    await this.#step({ type: 'tick' }, now);
    const { phase } = this.#load();
    if (phase === 'off' || phase === 'podium') return;
    // One nickname per device, and it does not change.
    if (this.#store.hasPlayer(pid)) return this.greet(ws, 'audience', pid, now);

    const checked = checkNick(raw);
    if (!checked.ok) return send(ws, { type: 'quizRefused', reason: checked.reason });
    if (this.#store.nickTaken(checked.key)) {
      return send(ws, { type: 'quizRefused', reason: 'taken' });
    }
    if (!this.#room.counts(pid, now) || !this.#hasPlace()) {
      return send(ws, { type: 'quizRefused', reason: 'full' });
    }
    this.#store.addPlayer(pid, checked.nick, checked.key);
    this.greet(ws, 'audience', pid, now);
    this.#countsChanged();
  }

  /** One script joining under many ids must not keep people out: those that left go first. */
  #hasPlace(): boolean {
    if (this.#store.playerCount() < PLAYERS_MAX) return true;
    const here = new Set<string>();
    for (const ws of openSockets(this.#ctx, 'audience')) {
      const { pid } = attachmentOf(ws);
      if (pid) here.add(pid);
    }
    return this.#store.dropIdlePlayer(here);
  }

  async #answer(
    ws: WebSocket,
    pid: string,
    roundId: string,
    choice: number,
    now: number,
  ): Promise<void> {
    // The server clock decides: past the deadline it is late, alarm or no alarm.
    await this.#step({ type: 'tick' }, now);
    const quiz = this.#quiz;
    const state = this.#load();
    const round = quiz?.rounds[state.round];
    if (state.phase !== 'question' || round?.id !== roundId) return;
    if (choice >= round.options.length || !this.#store.hasPlayer(pid)) return;

    const remaining = quizRemainingMs(state, now);
    const added = this.#store.addAnswer({
      round: round.id,
      pid,
      choice,
      at: now,
      ms: round.seconds * 1000 - remaining,
      points: choice === round.correct ? quizPoints(round, remaining) : 0,
    });
    if (added) this.#countsChanged();
    // Says which answer stands, which for a second try is the first one.
    const mine = this.#store.answer(round.id, pid)?.choice;
    send(ws, this.#question(round, state, now, mine));
  }

  /** Joins and answers come in bursts: the remote gets the counts with the next batch. */
  #countsChanged(): void {
    if (openSockets(this.#ctx, 'remote').length === 0) return;
    this.#room.outbox.atNextTurn(() => {
      const quiz = this.#quiz;
      const state = this.#load();
      if (!quiz || state.phase === 'off') return;
      const status = this.#status(quiz, state, 'remote');
      for (const ws of openSockets(this.#ctx, 'remote')) send(ws, status);
    });
  }

  // ------------------------------------------------------------ what goes out

  /** The new phase, to everyone. */
  #announce(quiz: QuizDeck, state: QuizState, now: number): void {
    const messages = this.#messages(quiz, state, now);
    for (const ws of openSockets(this.#ctx)) {
      const { role, pid } = attachmentOf(ws);
      for (const message of messages(role, pid)) send(ws, message);
    }
  }

  #status(quiz: QuizDeck, state: QuizState, role: Role): QuizServerMessage {
    const rounds = quiz.rounds.length;
    const { phase } = state;
    const position = phase === 'podium' ? rounds : state.round + 1;
    const status = { type: 'quizStatus' as const, phase, round: position, rounds };
    if (role !== 'remote' || phase === 'off') return status;
    const current = quiz.rounds[state.round];
    return {
      ...status,
      players: this.#store.playerCount(),
      answers: current ? this.#store.answerCount(current.id) : 0,
    };
  }

  #question(
    { id, question, options, seconds }: QuizRound,
    state: QuizState,
    now: number,
    mine?: number,
  ): QuizServerMessage {
    return {
      type: 'quizRound',
      id,
      question,
      options: [...options],
      seconds,
      remainingMs: quizRemainingMs(state, now),
      now,
      paused: state.phase === 'paused',
      ...(mine !== undefined && { mine }),
    };
  }

  /**
   * What each socket is told about a phase, worked out once however many phones there are;
   * `only` narrows it to one phone.
   */
  #messages(quiz: QuizDeck, state: QuizState, now: number, only?: string): Messages {
    const { phase } = state;
    const round = quiz.rounds[state.round];
    const players =
      phase === 'off'
        ? []
        : only === undefined
          ? this.#store.ranking()
          : [this.#store.player(only)].filter((player) => player !== null);
    const byPid = new Map<string, QuizPlayer>(players.map((player) => [player.pid, player]));
    const answers =
      round && phase !== 'off'
        ? only === undefined || phase === 'revealed'
          ? this.#store.answers(round.id)
          : new Map([[only, this.#store.answer(round.id, only)]])
        : new Map<string, null>();
    const given = [...answers.values()].filter((answer) => answer !== null);
    const counts = phase === 'revealed' && round ? countsOf(round.options.length, given) : [];
    const plain = this.#status(quiz, state, 'audience');
    // The head counts are only read when a remote may get them.
    const counted = only === undefined ? this.#status(quiz, state, 'remote') : plain;
    const top = players
      .filter((player) => player.score > 0)
      .slice(0, QUIZ_LIMITS.top)
      .map(place);
    // The podium needs everyone, even for a phone greeted alone.
    const places =
      phase === 'podium'
        ? podiumOf(only === undefined ? players : this.#store.ranking(), quiz.podium)
        : [];

    return (role, pid) => {
      const own = role === 'audience' && pid ? byPid.get(pid) : undefined;
      const me = own && {
        nick: own.nick,
        score: own.score,
        place: state.done.length ? own.place : null,
      };
      const messages: QuizServerMessage[] = [role === 'remote' ? counted : plain];
      if (phase === 'off') return messages;

      if (phase === 'podium') {
        messages.push({ type: 'quizPodium', places, ...(me && { me }) });
      } else if (phase === 'revealed' && round) {
        const answer = pid ? answers.get(pid) : undefined;
        messages.push({
          type: 'quizReveal',
          id: round.id,
          question: round.question,
          options: [...round.options],
          correct: round.correct,
          counts,
          ...(own && { mine: { choice: answer?.choice ?? null, points: answer?.points ?? 0 } }),
        });
        if (role !== 'audience') {
          messages.push({ type: 'quizStanding', top });
        } else if (me) {
          messages.push({ type: 'quizStanding', me });
        }
      } else {
        if (me) messages.push({ type: 'quizStanding', me });
        if (round) {
          const mine = role === 'audience' && pid ? answers.get(pid)?.choice : undefined;
          messages.push(this.#question(round, state, now, mine));
        }
      }
      return messages;
    };
  }
}
