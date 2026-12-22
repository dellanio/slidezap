/**
 * The live connection of a room as a plain state machine. Everything it touches — socket, HTTP,
 * clock, browser events — is handed in, so the tests drive it without a browser or a network.
 */
import {
  CLOSE,
  initialClient,
  LIMITS,
  PING,
  PING_EVERY_MS,
  reduce,
  WAKE_PING,
  type AudienceMessage,
  type Client,
  type MessageByRole,
  type Metrics,
  type QuizServerMessage,
  type ReactionKind,
  type Role,
  type ServerMessage,
  type ViewByRole,
  type VoteChoice,
} from '@slidezap/protocol';
import { ImageInbox } from './images.ts';
import type { Phase, PushedImages, RoomEvents } from './types.ts';

export interface SocketHandlers {
  open(): void;
  message(data: unknown): void;
  close(code: number): void;
}

export interface Socket {
  send(data: string): void;
  close(): void;
}

export interface HttpReply {
  status: number;
  json(): Promise<unknown>;
}

export interface ConnectionDeps {
  socket(path: string, handlers: SocketHandlers): Socket;
  /** With `body` it is a POST of that JSON; without, a GET. Rejects on a network failure. */
  http(path: string, body?: unknown): Promise<HttpReply>;
  /** Device clock in epoch milliseconds. */
  now(): number;
  /** From 0 to 1, like `Math.random`. */
  random(): number;
  participantId(code: string): string;
  window: EventTarget;
  document: EventTarget & { readonly visibilityState: string };
}

export interface MyVote {
  pollId: number;
  choice: VoteChoice | null;
}

const BACKOFF_MS = [500, 1000, 2000, 4000, 8000, 10_000];
/** A socket that neither opens nor fails within this time counts as failed. */
const CONNECT_TIMEOUT_MS = 10_000;
/** Silence allowed after a ping. */
const PONG_TIMEOUT_MS = 10_000;
/** Shorter wait when the tab comes back: phones drop sockets without saying so. */
const RESUME_TIMEOUT_MS = 3000;
/**
 * Failed attempts before the audience tries plain HTTP, on a network where no socket has opened.
 * Where one has, a failure is a hiccup of the server and the socket is worth insisting on.
 */
const FALLBACK_AFTER = 3;
const POLL_MS = 20_000;
const SOCKET_RETRY_MS = 120_000;
const REACTION_GAP_MS = 1000;
/** The room batches vote counts, so reading right after a vote would still get the old ones. */
const AFTER_VOTE_MS = 2 * LIMITS.flushMs;
/** Tries to read the final state over HTTP before giving up. */
const FINAL_READS = 6;
/** Below any close code of the server: the connection was lost on this side. */
const LOST = 1006;

const FINAL: readonly Phase[] = ['ended', 'full', 'notFound', 'gone', 'unauthorized', 'replaced'];

type Timer = ReturnType<typeof setTimeout> | undefined;

interface PendingVote {
  pollId: number;
  choice: VoteChoice;
  via: 'socket' | 'http';
}

type Listeners = { [K in keyof RoomEvents]: Set<(value: RoomEvents[K]) => void> };

const isQuiz = (message: { type: string }): message is QuizServerMessage =>
  message.type.startsWith('quiz');

export class RoomConnection<R extends Role> {
  phase: Phase = 'connecting';
  metrics: Metrics | null = null;

  private client: Client<ViewByRole[R]> = initialClient<ViewByRole[R]>();
  private readonly role: R;
  private readonly code: string;
  private readonly deps: ConnectionDeps;
  private readonly onChange: () => void;
  private readonly listeners: Listeners = {
    burst: new Set(),
    pointer: new Set(),
    refused: new Set(),
    quiz: new Set(),
    open: new Set(),
  };

  private started = false;
  private stopped = false;
  private socket: Socket | null = null;
  /** Tells apart the handlers of the current socket from those of one already given up. */
  private generation = 0;
  private opened = false;
  private overHttp = false;
  private attempt = 0;
  private unopened = 0;
  private everOpened = false;
  private polling = false;
  private finalReads = 0;

  private retryTimer: Timer;
  private connectTimer: Timer;
  private pingTimer: Timer;
  private pongTimer: Timer;
  private pollTimer: Timer;
  private socketRetryTimer: Timer;
  private reactionTimer: Timer;
  private finalTimer: Timer;

  private readonly images = new ImageInbox(() => this.onChange());
  /** The room said that slide images also come over this socket. */
  private imagesPushed = false;

  private confirmedVote: MyVote | null = null;
  private pendingVotes: PendingVote[] = [];
  private readonly reactions = new Map<ReactionKind, number>();
  private reactionSentAt = Number.NEGATIVE_INFINITY;

  constructor(role: R, code: string, deps: ConnectionDeps, onChange: () => void = () => {}) {
    this.role = role;
    this.code = code;
    this.deps = deps;
    this.onChange = onChange;
  }

  get state(): ViewByRole[R] | null {
    return this.client.state;
  }

  /** The latest choice made on this device, or what the server last confirmed. */
  get myVote(): MyVote | null {
    const pending = this.pendingVotes.at(-1);
    return pending ? { pollId: pending.pollId, choice: pending.choice } : this.confirmedVote;
  }

  get pushed(): PushedImages | null {
    return this.images.view;
  }

  now(): number {
    return this.deps.now() + this.client.clockOffset;
  }

  on<K extends keyof RoomEvents>(event: K, listener: (value: RoomEvents[K]) => void): () => void {
    const set: Set<(value: RoomEvents[K]) => void> = this.listeners[event];
    set.add(listener);
    return () => void set.delete(listener);
  }

  start(): void {
    if (this.started || this.stopped) return;
    this.started = true;
    this.deps.window.addEventListener('online', this.resume);
    this.deps.window.addEventListener('offline', this.goOffline);
    this.deps.document.addEventListener('visibilitychange', this.visibility);
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    this.unlisten();
    this.clearTimers();
    clearTimeout(this.finalTimer);
    this.discardSocket();
  }

  send(message: MessageByRole[R]): boolean {
    if (this.stopped || this.isFinal()) return false;
    if (this.role === 'audience') return this.sendAsAudience(message as AudienceMessage);
    return this.write(message);
  }

  // ---------------------------------------------------------------- socket

  private connect(): void {
    if (this.stopped || this.isFinal() || this.socket) return;
    clearTimeout(this.retryTimer);
    const generation = ++this.generation;
    const current = () => generation === this.generation;
    this.connectTimer = setTimeout(() => this.drop(LOST), CONNECT_TIMEOUT_MS);
    try {
      this.socket = this.deps.socket(`/ws/${this.code}/${this.role}`, {
        open: () => {
          if (current()) this.handleOpen();
        },
        message: (data) => {
          if (current()) this.handleMessage(data);
        },
        close: (code) => {
          if (current()) this.drop(code);
        },
      });
    } catch {
      this.drop(LOST);
    }
  }

  private handleOpen(): void {
    this.opened = true;
    this.everOpened = true;
    this.unopened = 0;
    clearTimeout(this.connectTimer);
    if (this.overHttp) this.leaveHttp();
    if (this.role === 'audience') {
      this.write({ type: 'hello', participantId: this.deps.participantId(this.code) });
    }
    this.emit('open', null);
    this.schedulePing();
  }

  private handleMessage(data: unknown): void {
    if (data instanceof ArrayBuffer && this.role === 'audience') {
      this.clearPongTimer();
      this.images.add(data);
      this.onChange();
      return;
    }
    if (typeof data !== 'string') return;
    let message: ServerMessage<ViewByRole[R]>;
    try {
      message = JSON.parse(data) as ServerMessage<ViewByRole[R]>;
    } catch {
      return;
    }
    // Any frame proves the connection is alive, not only the pong.
    this.clearPongTimer();

    switch (message.type) {
      case 'pong':
        return;
      case 'burst':
        this.emit('burst', message.counts);
        return;
      case 'pointer':
        this.emit('pointer', message);
        return;
      case 'metrics': {
        const { connected, reactions10s, screenOnline, screenPaired } = message;
        this.metrics = { connected, reactions10s, screenOnline, screenPaired };
        break;
      }
      case 'myVote':
        this.settleVote(message.pollId, message.choice);
        break;
      default: {
        // The quiz keeps its own state, apart from the one of the room.
        if (isQuiz(message)) return this.emit('quiz', message);
        const wasStale = this.client.stale;
        this.client = reduce(this.client, message, this.deps.now());
        if (this.client.stale && !wasStale) this.write({ type: 'sync' });
        if (message.type === 'snapshot') {
          this.imagesPushed = message.images === 'ws';
          this.attempt = 0;
          this.phase = 'live';
        } else if (message.type === 'delta') {
          if (message.burst) this.emit('burst', message.burst);
        }
        const room = this.client.state;
        if (this.imagesPushed && room) {
          const current = room.slides.find((slide) => slide.n === room.slide);
          this.images.expect(current?.h1280 ?? null);
        }
        if (message.type === 'ended' || this.client.state?.status === 'ended') {
          this.finish('ended');
          if (this.role === 'audience' && this.client.state?.status !== 'ended') {
            void this.readFinalState();
          }
          return;
        }
      }
    }
    this.onChange();
  }

  /** The current connection is over: decide what comes next from the close code. */
  private drop(code: number): void {
    if (this.stopped) return;
    const wasOpen = this.opened;
    this.discardSocket();
    this.clearPingTimers();
    clearTimeout(this.connectTimer);
    // What was waiting on this socket is lost; the HTTP fallback keeps its own going.
    if (wasOpen) {
      this.clearReactions();
      this.loseSocketVotes();
    }
    if (this.isFinal()) return;

    switch (code) {
      case CLOSE.ended:
        this.finish('ended');
        if (this.role === 'audience' && this.client.state?.status !== 'ended') {
          void this.readFinalState();
        }
        return;
      case CLOSE.unauthorized:
        this.finish('unauthorized');
        return;
      case CLOSE.full:
        this.finish('full');
        if (this.role === 'audience') void this.readFinalState();
        return;
      case CLOSE.notFound:
        void this.lookUpMissing();
        return;
      case CLOSE.replaced:
        this.finish('replaced');
        return;
    }

    if (!wasOpen) this.unopened += 1;
    if (this.overHttp) {
      this.scheduleSocketRetry();
    } else {
      this.phase = 'reconnecting';
      this.scheduleRetry();
      if (this.role === 'audience' && !this.everOpened && this.unopened >= FALLBACK_AFTER)
        void this.poll();
    }
    this.onChange();
  }

  private discardSocket(): void {
    const socket = this.socket;
    this.socket = null;
    this.opened = false;
    this.generation += 1;
    socket?.close();
  }

  private write(message: unknown): boolean {
    if (!this.socket || !this.opened) return false;
    try {
      this.socket.send(typeof message === 'string' ? message : JSON.stringify(message));
      return true;
    } catch {
      return false;
    }
  }

  private scheduleRetry(): void {
    const base = BACKOFF_MS[Math.min(this.attempt, BACKOFF_MS.length - 1)] ?? 10_000;
    this.attempt += 1;
    clearTimeout(this.retryTimer);
    // Between half and all of the step, so that a room does not come back at the same instant.
    this.retryTimer = setTimeout(() => this.connect(), base * (1 - this.deps.random() / 2));
  }

  private schedulePing(): void {
    clearTimeout(this.pingTimer);
    this.pingTimer = setTimeout(() => {
      this.write(this.role === 'remote' ? WAKE_PING : PING);
      this.expectAnswer(PONG_TIMEOUT_MS);
      this.schedulePing();
    }, PING_EVERY_MS[this.role]);
  }

  private expectAnswer(within: number): void {
    this.pongTimer ??= setTimeout(() => this.drop(LOST), within);
  }

  private clearPongTimer(): void {
    clearTimeout(this.pongTimer);
    this.pongTimer = undefined;
  }

  private clearPingTimers(): void {
    clearTimeout(this.pingTimer);
    this.clearPongTimer();
  }

  // ---------------------------------------------------------------- browser events

  private readonly visibility = (): void => {
    if (this.deps.document.visibilityState !== 'visible') return;
    if (this.socket && this.opened) {
      this.write({ type: 'sync' });
      this.clearPongTimer();
      this.expectAnswer(RESUME_TIMEOUT_MS);
    } else {
      this.reconnectNow();
    }
  };

  /** The network changed: whatever socket there was belongs to the old one. */
  private readonly resume = (): void => {
    if (this.isFinal()) return;
    if (this.socket && this.opened) {
      this.drop(LOST);
    }
    // The new network may be one that blocks sockets.
    this.everOpened = false;
    this.unopened = 0;
    this.reconnectNow();
  };

  private reconnectNow(): void {
    if (this.isFinal()) return;
    this.attempt = 0;
    this.discardSocket();
    clearTimeout(this.connectTimer);
    clearTimeout(this.socketRetryTimer);
    this.connect();
    if (this.overHttp) void this.poll();
  }

  private readonly goOffline = (): void => {
    if (this.isFinal()) return;
    if (this.socket) this.drop(LOST);
    this.phase = 'reconnecting';
    this.onChange();
  };

  // ---------------------------------------------------------------- audience

  private sendAsAudience(message: AudienceMessage): boolean {
    const connected = this.opened || (this.overHttp && this.phase === 'http');
    switch (message.type) {
      case 'react':
        if (!connected) return false;
        this.queueReaction(message.kind, message.count ?? 1);
        return true;
      case 'vote':
        return connected && this.castVote(message.choice);
      case 'clickLink':
        if (this.overHttp) {
          void this.post('click', { linkId: message.linkId });
          return true;
        }
        return this.write(message);
      default:
        return this.write(message);
    }
  }

  private castVote(choice: VoteChoice): boolean {
    const poll = this.client.state?.poll;
    if (!poll?.open) return false;
    const vote: PendingVote = { pollId: poll.id, choice, via: this.overHttp ? 'http' : 'socket' };
    if (vote.via === 'socket' && !this.write({ type: 'vote', choice })) return false;
    this.pendingVotes.push(vote);
    this.onChange();
    if (vote.via === 'http') void this.postVote(vote);
    return true;
  }

  /** The server answers each vote in order with the choice it kept. */
  private settleVote(pollId: number, choice: VoteChoice | null): void {
    const index = this.pendingVotes.findIndex((vote) => vote.via === 'socket');
    const [sent] = index === -1 ? [] : this.pendingVotes.splice(index, 1);
    this.confirmedVote = { pollId, choice };
    if (sent && sent.choice !== choice) this.emit('refused', 'vote');
  }

  private loseSocketVotes(): void {
    const kept = this.pendingVotes.filter((vote) => vote.via === 'http');
    if (kept.length === this.pendingVotes.length) return;
    this.pendingVotes = kept;
    this.emit('refused', 'vote');
  }

  private async postVote(vote: PendingVote): Promise<void> {
    const accepted = await this.post('vote', { choice: vote.choice });
    if (this.stopped) return;
    this.pendingVotes = this.pendingVotes.filter((other) => other !== vote);
    if (accepted) {
      this.confirmedVote = { pollId: vote.pollId, choice: vote.choice };
      // The next poll is up to 20 s away, too long to see the count move.
      if (this.overHttp) {
        clearTimeout(this.pollTimer);
        this.pollTimer = setTimeout(() => void this.poll(), AFTER_VOTE_MS);
      }
    } else {
      this.emit('refused', 'vote');
    }
    this.onChange();
  }

  private queueReaction(kind: ReactionKind, count: number): void {
    const total = (this.reactions.get(kind) ?? 0) + count;
    this.reactions.set(kind, Math.min(total, LIMITS.reactionBurst));
    if (this.reactionTimer === undefined) this.flushReaction();
  }

  /** At most one message a second; taps in between add to its count. */
  private flushReaction(): void {
    clearTimeout(this.reactionTimer);
    this.reactionTimer = undefined;
    const next = this.reactions.entries().next().value;
    if (!next) return;
    const wait = this.reactionSentAt + REACTION_GAP_MS - this.deps.now();
    if (wait <= 0) {
      const [kind, count] = next;
      this.reactions.delete(kind);
      this.reactionSentAt = this.deps.now();
      if (this.overHttp) {
        void this.post('react', { kind, count }).then((accepted) => {
          if (!accepted && !this.stopped) this.emit('refused', 'react');
        });
      } else {
        this.write({ type: 'react', kind, count });
      }
      if (this.reactions.size === 0) return;
    }
    this.reactionTimer = setTimeout(() => this.flushReaction(), wait > 0 ? wait : REACTION_GAP_MS);
  }

  // ---------------------------------------------------------------- HTTP

  private async post(action: 'vote' | 'react' | 'click', body: object): Promise<boolean> {
    try {
      const reply = await this.deps.http(`/api/j/${this.code}/${action}`, {
        pid: this.deps.participantId(this.code),
        ...body,
      });
      return reply.status >= 200 && reply.status < 300;
    } catch {
      return false;
    }
  }

  private async readState(
    query: string,
  ): Promise<{ status: number; snapshot: ServerMessage<ViewByRole[R]> | null }> {
    try {
      const reply = await this.deps.http(`/api/j/${this.code}/state${query}`);
      if (reply.status !== 200) return { status: reply.status, snapshot: null };
      const body = (await reply.json()) as { seq: number; now?: number; state: ViewByRole[R] };
      const snapshot: ServerMessage<ViewByRole[R]> = {
        type: 'snapshot',
        seq: body.seq,
        now: body.now ?? this.now(),
        state: body.state,
      };
      return { status: 200, snapshot };
    } catch {
      return { status: 0, snapshot: null };
    }
  }

  /** One round of the HTTP fallback. The first good answer switches to it. */
  private async poll(): Promise<void> {
    if (this.polling || this.stopped || this.isFinal()) return;
    this.polling = true;
    clearTimeout(this.pollTimer);
    const since = this.client.state ? `&since=${this.client.seq}` : '';
    const { status, snapshot } = await this.readState(
      `?pid=${this.deps.participantId(this.code)}${since}`,
    );
    this.polling = false;
    // A socket that opened meanwhile wins over this answer.
    if (this.stopped || this.isFinal() || this.opened) return;

    if (status === 404 || status === 410) {
      this.finish(status === 404 ? 'notFound' : 'gone');
      return;
    }
    const answered = status === 200 || status === 304 || status === 429;
    if (answered) {
      if (!this.overHttp) this.enterHttp();
      if (snapshot) this.client = reduce(this.client, snapshot, this.deps.now());
      this.phase = status === 429 ? 'crowded' : 'http';
      if (this.client.state?.status === 'ended') {
        this.finish('ended');
        return;
      }
    } else if (this.overHttp) {
      this.phase = 'reconnecting';
    }
    // Without any answer yet the plain socket retries go on.
    if (this.overHttp) this.pollTimer = setTimeout(() => void this.poll(), POLL_MS);
    this.onChange();
  }

  private enterHttp(): void {
    this.overHttp = true;
    clearTimeout(this.retryTimer);
    // An attempt still in flight schedules the next one when it fails.
    if (!this.socket) this.scheduleSocketRetry();
  }

  private leaveHttp(): void {
    this.overHttp = false;
    clearTimeout(this.pollTimer);
    clearTimeout(this.socketRetryTimer);
  }

  private scheduleSocketRetry(): void {
    clearTimeout(this.socketRetryTimer);
    this.socketRetryTimer = setTimeout(() => this.connect(), SOCKET_RETRY_MS);
  }

  /** One read of the state of a room that is over or full. No polling after an answer. */
  private async readFinalState(): Promise<void> {
    const { status, snapshot } = await this.readState('');
    if (this.stopped) return;
    if (status === 404 || status === 410) {
      this.finish(status === 404 ? 'notFound' : 'gone');
    } else if (snapshot) {
      this.client = reduce(this.client, snapshot, this.deps.now());
      if (this.client.state?.status === 'ended') this.phase = 'ended';
      this.onChange();
    } else if (++this.finalReads < FINAL_READS) {
      const delay = BACKOFF_MS[this.finalReads - 1] ?? 10_000;
      this.finalTimer = setTimeout(() => void this.readFinalState(), delay);
    }
  }

  /** A 4004 close does not say whether the room never existed or has expired; HTTP does. */
  private async lookUpMissing(): Promise<void> {
    const generation = this.generation;
    const { status, snapshot } = await this.readState('');
    if (this.stopped || this.isFinal() || generation !== this.generation) return;
    if (status === 404 || status === 410) {
      this.finish(status === 404 ? 'notFound' : 'gone');
      return;
    }
    if (snapshot) {
      this.client = reduce(this.client, snapshot, this.deps.now());
      if (this.client.state?.status === 'ended') {
        this.finish('ended');
        return;
      }
    }
    this.phase = 'reconnecting';
    this.scheduleRetry();
    this.onChange();
  }

  // ---------------------------------------------------------------- end of life

  private isFinal(): boolean {
    return FINAL.includes(this.phase);
  }

  private finish(phase: Phase): void {
    this.phase = phase;
    this.unlisten();
    this.clearTimers();
    this.discardSocket();
    this.pendingVotes = [];
    this.onChange();
  }

  private unlisten(): void {
    this.deps.window.removeEventListener('online', this.resume);
    this.deps.window.removeEventListener('offline', this.goOffline);
    this.deps.document.removeEventListener('visibilitychange', this.visibility);
  }

  private clearTimers(): void {
    clearTimeout(this.retryTimer);
    clearTimeout(this.connectTimer);
    clearTimeout(this.pollTimer);
    clearTimeout(this.socketRetryTimer);
    this.clearReactions();
    this.clearPingTimers();
    this.images.stopWaiting();
  }

  private clearReactions(): void {
    this.reactions.clear();
    clearTimeout(this.reactionTimer);
    this.reactionTimer = undefined;
  }

  private emit<K extends keyof RoomEvents>(event: K, value: RoomEvents[K]): void {
    const set: Set<(value: RoomEvents[K]) => void> = this.listeners[event];
    for (const listener of set) listener(value);
  }
}
