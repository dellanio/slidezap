import { ROOM_CEILINGS } from '@slidezap/protocol';
import type { RoomStore } from './store.js';

const MINUTE = 60_000;

/** Ceilings of one room. */
export interface RoomLimits {
  participants: number;
  newParticipantsPerMinute: number;
  voteChangesPerPoll: number;
}

export const defaultLimits = (): RoomLimits => ({
  participants: ROOM_CEILINGS.participantsPerRoom,
  newParticipantsPerMinute: ROOM_CEILINGS.newParticipantsPerMinute,
  voteChangesPerPoll: ROOM_CEILINGS.voteChangesPerPoll,
});

/**
 * Which devices count in a room. The `participants` table is the truth and this mirrors it, read
 * once after each restart: the ceilings survive hibernation and cost no extra write.
 */
export class Roster {
  readonly #store: RoomStore;
  readonly #limits: RoomLimits;
  #known: Set<string> | null = null;
  /** When the devices of the last minute arrived, oldest first. */
  #joins: number[] = [];

  constructor(store: RoomStore, limits: RoomLimits) {
    this.#store = store;
    this.#limits = limits;
  }

  has(pid: string): boolean {
    return this.#load().has(pid);
  }

  /** Records a visit of the device, unless it is new and the room is at a ceiling. */
  admit(pid: string, now: number): 'known' | 'joined' | 'refused' {
    const known = this.#load();
    const isNew = !known.has(pid);
    if (isNew) {
      while (this.#joins[0] !== undefined && now - this.#joins[0] >= MINUTE) this.#joins.shift();
      if (
        known.size >= this.#limits.participants ||
        this.#joins.length >= this.#limits.newParticipantsPerMinute
      ) {
        return 'refused';
      }
      known.add(pid);
      this.#joins.push(now);
    }
    this.#store.seeParticipant(pid, now);
    return isNew ? 'joined' : 'known';
  }

  reset(): void {
    this.#known = null;
    this.#joins = [];
  }

  #load(): Set<string> {
    if (this.#known) return this.#known;
    const rows = this.#store.participants();
    this.#known = new Set(rows.map((row) => row.pid));
    this.#joins = rows.map((row) => row.firstAt);
    return this.#known;
  }
}
