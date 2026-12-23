import { describe, expect, it } from 'vitest';
import { diffView } from '../src/patch.js';
import { initialClient, reduce, type Client } from '../src/reduce.js';
import { applyCommand } from '../src/room.js';
import type {
  PublicState,
  Role,
  RoomCommand,
  RoomState,
  ServerMessage,
  VoteChoice,
} from '../src/types.js';
import { viewFor } from '../src/view.js';
import { fakeHash, makeDeck, makeState } from './fixtures.js';

const SLIDES = 12;
const ROLES: Role[] = ['audience', 'screen', 'remote'];
const deck = makeDeck(SLIDES, 15);

/** mulberry32: small and reproducible from the seed. */
function random(seed: number) {
  let a = seed;
  return (n: number): number => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n);
  };
}

function randomCommand(next: (n: number) => number): RoomCommand {
  const on = next(2) === 0;
  const choice = (): VoteChoice => (next(2) === 0 ? 'up' : 'down');
  // `end` is rare, so that most sequences run long.
  if (next(80) === 0) return { type: 'end' };
  switch (next(8)) {
    case 0:
      return { type: 'nav', dir: on ? 'next' : 'prev' };
    case 1:
      return { type: 'goto', slide: next(SLIDES + 4) - 1 };
    case 2:
      return { type: 'share', on };
    case 3:
      return { type: 'poll', open: on };
    case 4:
      return { type: 'vote', choice: choice(), previous: next(3) === 0 ? null : choice() };
    case 5:
      return { type: 'blackout', on };
    case 6:
      return { type: 'qrExpand', on };
    default:
      return { type: 'timerReset' };
  }
}

/** What goes over the wire is JSON, so the test sends it as JSON too. */
const wire = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function assertNoLeak(state: RoomState, exposable: Set<number>) {
  const view = viewFor('audience', state, deck);
  const json = JSON.stringify(view);
  expect(json).not.toContain('SECRET-NOTE');
  expect(json).not.toContain('notesBySlide');
  expect(json).not.toContain('deckImages');
  for (let n = 1; n <= SLIDES; n++) {
    const hidden =
      n > state.maxSlideReached ||
      state.withheld.includes(n) ||
      !exposable.has(n) ||
      state.blackout ||
      (!state.shareOn && n === state.slide);
    if (hidden) {
      expect(json).not.toContain(fakeHash(n, 1280));
      expect(json).not.toContain(fakeHash(n, 1920));
    }
  }
}

describe('random command sequences', () => {
  it.each(Array.from({ length: 60 }, (_, i) => i + 1))('seed %i', (seed) => {
    const next = random(seed);
    let state = makeState(deck);
    let sent = state;
    let seq = 1;
    /** Slides that were on stage, or passed over, while sharing: the only ones that may leak. */
    const exposable = new Set([1]);

    const snapshot = (role: Role): ServerMessage => ({
      type: 'snapshot',
      seq,
      now: 0,
      state: wire<PublicState>(viewFor(role, state, deck)),
    });
    const clients = new Map<Role, Client>(
      ROLES.map((role) => [role, reduce(initialClient(), snapshot(role), 0)]),
    );

    for (let i = 0; i < 150; i++) {
      const before = state;
      state = applyCommand(state, randomCommand(next), { now: 2_000 + i }).state;
      if (state.shareOn) {
        exposable.add(state.slide);
        for (let n = before.maxSlideReached + 1; n <= state.maxSlideReached; n++) exposable.add(n);
      }
      assertNoLeak(state, exposable);

      // Several commands may land in the same output batch.
      if (next(3) === 0) continue;

      seq++;
      const lost = next(12) === 0;
      for (const role of ROLES) {
        const patch = diffView<PublicState>(viewFor(role, sent, deck), viewFor(role, state, deck));
        if (lost) continue;
        const message: ServerMessage = { type: 'delta', seq, patch: wire(patch ?? {}) };
        let client = reduce(clients.get(role) ?? initialClient(), message, 0);
        // A gap makes the client ask for a new snapshot.
        if (client.stale) client = reduce(client, snapshot(role), 0);
        clients.set(role, client);
        expect(client.state).toEqual(wire(viewFor(role, state, deck)));
      }
      sent = state;
    }

    for (const role of ROLES) {
      const client = reduce(clients.get(role) ?? initialClient(), snapshot(role), 0);
      expect(client.state).toEqual(wire(viewFor(role, state, deck)));
    }
  });
});
