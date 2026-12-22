import { LIMITS } from '@slidezap/protocol';
import type { RoomStore, TimerKind } from './store.js';

/** The idle deadline moves at most this often, since each move writes a row and the alarm. */
const IDLE_STEP_MS = 60 * 60 * 1000;

/** A Durable Object has one alarm: the deadlines live in a table and it points at the earliest. */
export class Timers {
  readonly #storage: DurableObjectStorage;
  readonly #store: RoomStore;
  #idleDue: number | null = null;

  constructor(storage: DurableObjectStorage, store: RoomStore) {
    this.#storage = storage;
    this.#store = store;
  }

  /** Marks the room as used. */
  async touch(now: number): Promise<void> {
    const due = now + LIMITS.idleRoomMs;
    this.#idleDue ??= this.#store.timer('idle') ?? 0;
    if (due - this.#idleDue < IDLE_STEP_MS) return;
    this.#idleDue = due;
    await this.set('idle', due);
  }

  async set(kind: TimerKind, dueAt: number): Promise<void> {
    this.#store.setTimer(kind, dueAt);
    await this.arm();
  }

  async clear(kind: TimerKind): Promise<void> {
    if (kind === 'idle') this.#idleDue = null;
    this.#store.deleteTimer(kind);
    await this.arm();
  }

  async arm(): Promise<void> {
    const next = this.#store.nextDue();
    const current = await this.#storage.getAlarm();
    if (next === current) return;
    if (next === null) {
      await this.#storage.deleteAlarm();
    } else {
      this.#store.countRow();
      await this.#storage.setAlarm(next);
    }
  }

  reset(): void {
    this.#idleDue = null;
  }
}
