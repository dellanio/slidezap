import { describe, expect, it } from 'vitest';
import { initialClient, reduce, type Client } from '../src/reduce.js';
import type { ServerMessage } from '../src/types.js';
import { viewFor } from '../src/view.js';
import { makeDeck, makeState } from './fixtures.js';

const deck = makeDeck();
const state = viewFor('audience', makeState(deck), deck);
const snapshot = (seq: number, now = 10_000): ServerMessage => ({
  type: 'snapshot',
  seq,
  now,
  state,
});
const delta = (seq: number, slide: number): ServerMessage => ({
  type: 'delta',
  seq,
  patch: { slide },
});
const connected = (): Client => reduce(initialClient(), snapshot(5), 9_000);

describe('reduce', () => {
  it('starts empty', () => {
    expect(initialClient()).toEqual({ seq: 0, state: null, clockOffset: 0, stale: false });
  });

  it('takes a snapshot and measures the clock', () => {
    expect(connected()).toEqual({ seq: 5, state, clockOffset: 1_000, stale: false });
  });

  it('applies the next delta only', () => {
    const client = reduce(connected(), delta(6, 2), 9_000);
    expect(client.seq).toBe(6);
    expect(client.state?.slide).toBe(2);
    expect(reduce(client, delta(6, 3), 9_000)).toBe(client);
    expect(reduce(client, delta(2, 3), 9_000)).toBe(client);
  });

  it('goes stale on a gap, without applying', () => {
    const client = reduce(connected(), delta(7, 3), 9_000);
    expect(client).toMatchObject({ seq: 5, stale: true, state: { slide: 1 } });
    expect(reduce(client, delta(8, 4), 9_000)).toBe(client);
  });

  it('goes stale on a delta before the first snapshot', () => {
    expect(reduce(initialClient(), delta(1, 2), 0)).toMatchObject({ state: null, stale: true });
  });

  it('lets a snapshot win, even with a lower seq', () => {
    const stale = reduce(connected(), delta(9, 3), 9_000);
    expect(reduce(stale, snapshot(2), 9_000)).toMatchObject({ seq: 2, stale: false });
  });

  it('marks the end of the room', () => {
    const message: ServerMessage = { type: 'ended', linksUntil: 77 };
    const client = reduce(connected(), message, 9_000);
    expect(client.state).toMatchObject({ status: 'ended', linksUntil: 77 });
    expect(reduce(initialClient(), message, 0).state).toBeNull();
  });

  it.each<ServerMessage>([
    { type: 'burst', counts: { clap: 3 } },
    { type: 'pointer', x: 0.5, y: 0.5, mode: 'laser' },
    { type: 'pointer', off: true },
    { type: 'metrics', connected: 3, reactions10s: 1, screenOnline: true, screenPaired: true },
    { type: 'myVote', pollId: 1, choice: 'up' },
    { type: 'pong' },
  ])('leaves the state alone on $type', (message) => {
    const client = connected();
    expect(reduce(client, message, 9_000)).toBe(client);
  });
});
