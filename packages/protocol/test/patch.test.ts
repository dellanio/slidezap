import { describe, expect, it } from 'vitest';
import { applyPatch, diffView } from '../src/patch.js';
import { applyCommand } from '../src/room.js';
import type { RoomCommand, RoomState } from '../src/types.js';
import { viewFor } from '../src/view.js';
import { makeDeck, makeState } from './fixtures.js';

const deck = makeDeck();
const step = (state: RoomState, command: RoomCommand) =>
  applyCommand(state, command, { now: 2_000 }).state;
const view = (state: RoomState) => viewFor('audience', state, deck);

describe('diffView and applyPatch', () => {
  it('is null when nothing visible changed', () => {
    const state = makeState(deck);
    expect(diffView(view(state), view(state))).toBeNull();
    expect(diffView(view(state), view(step(state, { type: 'qrExpand', on: true })))).toBeNull();
  });

  it('appends newly released slides and links', () => {
    const before = view(makeState(deck));
    const after = view(step(makeState(deck), { type: 'goto', slide: 3 }));
    const patch = diffView(before, after);
    expect(patch).toEqual({
      slide: 3,
      maxSlideReached: 3,
      slidesAppend: after.slides.slice(1),
      linksAppend: after.links.slice(1),
    });
    expect(applyPatch(before, patch ?? {})).toEqual(after);
    expect(before.slides).toHaveLength(1);
  });

  it('replaces the whole list when an item changed', () => {
    const state = step(makeState(deck), { type: 'goto', slide: 2 });
    const before = view(state);
    const after = view(step(state, { type: 'share', on: false }));
    const patch = diffView(before, after);
    expect(patch).toEqual({ shareOn: false, slides: after.slides });
    expect(applyPatch(before, patch ?? {})).toEqual(after);
  });

  it('replaces the links when a new one lands in the middle', () => {
    const shuffled = { ...deck, links: [...deck.links].reverse() };
    const before = viewFor('audience', makeState(shuffled), shuffled);
    const after = viewFor(
      'audience',
      step(makeState(shuffled), { type: 'goto', slide: 2 }),
      shuffled,
    );
    const patch = diffView(before, after);
    expect(patch?.links).toEqual(after.links);
    expect(patch?.linksAppend).toBeUndefined();
  });

  it('carries a value that goes back to null', () => {
    const open = viewFor('audience', step(makeState(deck), { type: 'poll', open: true }), deck);
    const none = view(makeState(deck));
    expect(diffView(open, none)).toEqual({ poll: null });
  });
});
