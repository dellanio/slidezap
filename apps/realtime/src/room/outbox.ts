import {
  diffView,
  LIMITS,
  viewFor,
  type Metrics,
  type PublicState,
  type ReactionCounts,
  type ReactionKind,
  type Role,
  type RoomDeck,
} from '@slidezap/protocol';
import { broadcast, openSockets, send } from './sockets.js';
import type { RoomRecord } from './store.js';

const ROLES: readonly Role[] = ['audience', 'screen', 'remote'];
/** While both wait, the remote's metrics take the place of a delta at most this often. */
const METRICS_TURN_MS = 1_000;

export interface OutboxSource {
  record(): RoomRecord | null;
  deck(): RoomDeck;
  save(record: RoomRecord): void;
  metrics(now: number): Metrics;
  /** True when the audience also gets slide images over its socket. */
  imagesOverSocket(): boolean;
}

/**
 * Everything that leaves the room. Slide and poll changes go at once; votes, reactions and
 * metrics wait for one 250 ms timer, which sends each client at most one message per turn.
 */
export class Outbox {
  readonly #ctx: DurableObjectState;
  readonly #source: OutboxSource;
  #timer: ReturnType<typeof setTimeout> | null = null;
  #burst: ReactionCounts | null = null;
  #metricsStale = false;
  #metricsSent: string | null = null;
  #metricsSentAt = 0;
  #task: (() => void) | null = null;

  constructor(ctx: DurableObjectState, source: OutboxSource) {
    this.#ctx = ctx;
    this.#source = source;
  }

  /** Call before replacing `record.state`: remembers what each role still has. */
  hold(record: RoomRecord): void {
    for (const role of ROLES) record.sent[role] ??= record.state;
  }

  schedule(): void {
    this.#timer ??= setTimeout(() => this.#turn(), LIMITS.flushMs);
  }

  /** Sends every pending state change now. The caller saves the record. */
  flush(record: RoomRecord): void {
    for (const role of ROLES) this.#publish(record, role);
  }

  addBurst(kind: ReactionKind, count: number): void {
    this.#burst ??= {};
    this.#burst[kind] = (this.#burst[kind] ?? 0) + count;
    this.schedule();
  }

  /** Runs with the next turn of the batch, once however often it is asked for. */
  atNextTurn(task: () => void): void {
    this.#task = task;
    this.schedule();
  }

  metricsChanged(): void {
    if (openSockets(this.#ctx, 'remote').length === 0) return;
    this.#metricsStale = true;
    this.schedule();
  }

  snapshot(ws: WebSocket, record: RoomRecord, role: Role): void {
    send(ws, {
      type: 'snapshot',
      seq: record.seq[role],
      now: Date.now(),
      state: viewFor(role, record.sent[role] ?? record.state, this.#source.deck()),
      ...(role === 'audience' && this.#source.imagesOverSocket() && { images: 'ws' }),
    });
  }

  /** For a remote that has just connected. */
  greetRemote(ws: WebSocket, now: number): void {
    const metrics = this.#source.metrics(now);
    send(ws, { type: 'metrics', ...metrics });
    if (openSockets(this.#ctx, 'remote').length === 1) {
      this.#metricsSent = JSON.stringify(metrics);
      this.#metricsSentAt = now;
    }
  }

  stop(): void {
    if (this.#timer !== null) clearTimeout(this.#timer);
    this.#timer = null;
    this.#burst = null;
    this.#metricsStale = false;
    this.#metricsSent = null;
    this.#task = null;
  }

  #turn(): void {
    this.#timer = null;
    const record = this.#source.record();
    if (!record) return;

    const burst = this.#burst;
    this.#burst = null;
    const held = Object.keys(record.sent).length > 0;

    for (const role of ['audience', 'screen'] as const) {
      // A pending burst rides inside the delta, so it never costs a second message.
      if (!this.#publish(record, role, burst) && burst) {
        broadcast(openSockets(this.#ctx, role), { type: 'burst', counts: burst });
      }
    }
    this.#remoteTurn(record);
    const task = this.#task;
    this.#task = null;
    task?.();

    if (held) this.#source.save(record);
    if (record.sent.remote || this.#metricsStale) this.schedule();
  }

  #remoteTurn(record: RoomRecord): void {
    const now = Date.now();
    if (this.#metricsStale) {
      const metrics = this.#source.metrics(now);
      const text = JSON.stringify(metrics);
      if (text === this.#metricsSent) {
        this.#metricsStale = false;
      } else if (!record.sent.remote || now - this.#metricsSentAt >= METRICS_TURN_MS) {
        this.#metricsStale = false;
        this.#metricsSent = text;
        this.#metricsSentAt = now;
        broadcast(openSockets(this.#ctx, 'remote'), { type: 'metrics', ...metrics });
        return;
      }
    }
    this.#publish(record, 'remote');
  }

  /** True when a delta went out for this role. */
  #publish(record: RoomRecord, role: Role, burst: ReactionCounts | null = null): boolean {
    const previous = record.sent[role];
    delete record.sent[role];
    if (!previous) return false;

    const deck = this.#source.deck();
    const patch = diffView<PublicState>(
      viewFor(role, previous, deck),
      viewFor(role, record.state, deck),
    );
    if (!patch) return false;

    record.seq[role] += 1;
    broadcast(openSockets(this.#ctx, role), {
      type: 'delta',
      seq: record.seq[role],
      patch,
      ...(burst && { burst }),
    });
    return true;
  }
}
