import { describe, expect, it } from 'vitest';
import { LIMITS } from '../src/limits.js';
import { applyCommand } from '../src/room.js';
import type { RoomCommand, RoomState } from '../src/types.js';
import { makeDeck, makeState } from './fixtures.js';

const NOW = 5_000;
const run = (state: RoomState, ...commands: RoomCommand[]) =>
  commands.reduce((s, command) => applyCommand(s, command, { now: NOW }).state, state);
const apply = (state: RoomState, command: RoomCommand) =>
  applyCommand(state, command, { now: NOW });
const goto = (slide: number): RoomCommand => ({ type: 'goto', slide });
const share = (on: boolean): RoomCommand => ({ type: 'share', on });
const NOW_FLUSH = { type: 'flush', immediate: true };

describe('createRoomState', () => {
  it('starts on the first slide, sharing, with no poll', () => {
    expect(makeState(makeDeck(8), 42)).toEqual({
      code: 'ABCD',
      status: 'live',
      slide: 1,
      totalSlides: 8,
      maxSlideReached: 1,
      withheld: [],
      shareOn: true,
      blackout: false,
      qrExpanded: false,
      startedAt: 42,
      timerStartedAt: 42,
      poll: null,
      nextPollId: 1,
      publicUrl: 'https://example.com/j/ABCD',
      endedAt: null,
      linksUntil: null,
    });
  });
});

describe('slides', () => {
  it('moves and keeps the furthest slide reached', () => {
    const state = run(makeState(), { type: 'nav', dir: 'next' }, goto(4), {
      type: 'nav',
      dir: 'prev',
    });
    expect(state.slide).toBe(3);
    expect(state.maxSlideReached).toBe(4);
  });

  it('clamps between the first and the last slide', () => {
    expect(run(makeState(), goto(99)).slide).toBe(5);
    expect(run(makeState(), goto(3), goto(-2)).slide).toBe(1);
    expect(run(makeState(), goto(2.9)).slide).toBe(2);
  });

  it('flushes at once and reports the change', () => {
    expect(apply(makeState(), goto(3)).effects).toEqual([
      { type: 'slideChanged', from: 1, to: 3 },
      NOW_FLUSH,
    ]);
  });

  it.each<RoomCommand>([
    { type: 'nav', dir: 'prev' },
    { type: 'goto', slide: 1 },
    { type: 'goto', slide: 0 },
    { type: 'goto', slide: Number.NaN },
    { type: 'blackout', on: false },
    { type: 'qrExpand', on: false },
    { type: 'share', on: true },
    { type: 'poll', open: false },
    { type: 'vote', choice: 'up', previous: null },
  ])('keeps the same object when %o changes nothing', (command) => {
    const state = makeState();
    const result = apply(state, command);
    expect(result.state).toBe(state);
    expect(result.effects).toEqual([]);
  });

  it('never mutates the state it receives', () => {
    const state = run(makeState(), share(false), goto(3), { type: 'poll', open: true });
    const copy = structuredClone(state);
    run(
      state,
      goto(5),
      share(true),
      goto(2),
      { type: 'vote', choice: 'up', previous: null },
      {
        type: 'end',
      },
    );
    expect(state).toEqual(copy);
  });
});

describe('stage switches', () => {
  it.each<[RoomCommand, keyof RoomState, unknown]>([
    [{ type: 'blackout', on: true }, 'blackout', true],
    [{ type: 'qrExpand', on: true }, 'qrExpanded', true],
    [{ type: 'share', on: false }, 'shareOn', false],
    [{ type: 'timerReset' }, 'timerStartedAt', NOW],
  ])('%o flushes at once', (command, key, value) => {
    const { state, effects } = apply(makeState(), command);
    expect(state[key]).toBe(value);
    expect(effects).toEqual([NOW_FLUSH]);
  });

  it('resetting the timer twice in the same instant changes nothing', () => {
    const state = run(makeState(), { type: 'timerReset' });
    expect(apply(state, { type: 'timerReset' }).state).toBe(state);
    expect(state.startedAt).toBe(1_000);
  });
});

describe('polls', () => {
  const open: RoomCommand = { type: 'poll', open: true };
  const close: RoomCommand = { type: 'poll', open: false };
  const voteUp: RoomCommand = { type: 'vote', choice: 'up', previous: null };

  it('opens a zeroed poll on the current slide', () => {
    const { state, effects } = apply(run(makeState(), goto(2)), open);
    expect(state.poll).toEqual({ id: 1, slide: 2, open: true, up: 0, down: 0 });
    expect(effects).toEqual([{ type: 'pollOpened', pollId: 1, slide: 2 }, NOW_FLUSH]);
  });

  it('closes the open poll before opening another', () => {
    const { state, effects } = apply(run(makeState(), open, voteUp), open);
    expect(state.poll).toEqual({ id: 2, slide: 1, open: true, up: 0, down: 0 });
    expect(effects).toEqual([
      { type: 'pollClosed', pollId: 1 },
      { type: 'pollOpened', pollId: 2, slide: 1 },
      NOW_FLUSH,
    ]);
  });

  it('keeps the numbers when closed, and never reuses an id', () => {
    const { state, effects } = apply(run(makeState(), open, voteUp), close);
    expect(state.poll).toEqual({ id: 1, slide: 1, open: false, up: 1, down: 0 });
    expect(effects).toEqual([{ type: 'pollClosed', pollId: 1 }, NOW_FLUSH]);
    expect(apply(state, close).state).toBe(state);
    expect(run(state, open).poll?.id).toBe(2);
  });

  it('stays open when the slide changes', () => {
    expect(run(makeState(), open, goto(3)).poll).toMatchObject({ slide: 1, open: true });
  });

  it('counts a vote without flushing at once', () => {
    const { state, effects } = apply(run(makeState(), open), voteUp);
    expect(state.poll).toMatchObject({ up: 1, down: 0 });
    expect(effects).toEqual([{ type: 'flush', immediate: false }]);
  });

  it('moves a changed vote and ignores a repeated one', () => {
    const state = run(makeState(), open, voteUp);
    expect(run(state, { type: 'vote', choice: 'down', previous: 'up' }).poll).toMatchObject({
      up: 0,
      down: 1,
    });
    expect(apply(state, { type: 'vote', choice: 'up', previous: 'up' }).state).toBe(state);
  });

  it('never counts below zero', () => {
    const state = run(makeState(), open, { type: 'vote', choice: 'up', previous: 'down' });
    expect(state.poll).toMatchObject({ up: 1, down: 0 });
  });

  it('refuses votes on a closed poll', () => {
    const state = run(makeState(), open, close);
    expect(apply(state, voteUp).state).toBe(state);
  });
});

describe('withheld slides', () => {
  it('withholds every slide first reached while sharing is paused', () => {
    expect(run(makeState(), goto(2), share(false), goto(5)).withheld).toEqual([3, 4, 5]);
  });

  it('does not withhold slides already reached', () => {
    expect(run(makeState(), goto(3), share(false), goto(1), goto(2)).withheld).toEqual([]);
  });

  it('releases only the current slide when sharing comes back', () => {
    const state = run(makeState(), share(false), goto(4), share(true));
    expect(state.withheld).toEqual([2, 3]);
  });

  it('releases a withheld slide when shown while sharing', () => {
    const state = run(makeState(), share(false), goto(4), share(true), goto(2));
    expect(state.withheld).toEqual([3]);
  });

  it('does not withhold slides jumped over while sharing', () => {
    expect(run(makeState(), goto(5)).withheld).toEqual([]);
  });
});

describe('end', () => {
  const ended = () =>
    apply(
      run(
        makeState(),
        { type: 'blackout', on: true },
        { type: 'qrExpand', on: true },
        { type: 'poll', open: true },
      ),
      { type: 'end' },
    );

  it('freezes the room and cleans the stage', () => {
    const { state, effects } = ended();
    expect(state).toMatchObject({
      status: 'ended',
      endedAt: NOW,
      linksUntil: NOW + LIMITS.linksPageMs,
      blackout: false,
      qrExpanded: false,
      poll: { open: false },
    });
    expect(effects).toEqual([{ type: 'pollClosed', pollId: 1 }, { type: 'ended' }, NOW_FLUSH]);
  });

  it.each<RoomCommand>([
    { type: 'nav', dir: 'next' },
    { type: 'goto', slide: 3 },
    { type: 'blackout', on: true },
    { type: 'qrExpand', on: true },
    { type: 'share', on: false },
    { type: 'poll', open: true },
    { type: 'vote', choice: 'up', previous: null },
    { type: 'timerReset' },
    { type: 'end' },
  ])('ignores %o afterwards', (command) => {
    const { state } = ended();
    const result = apply(state, command);
    expect(result.state).toBe(state);
    expect(result.effects).toEqual([]);
  });
});
