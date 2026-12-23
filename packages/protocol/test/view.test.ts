import { describe, expect, it } from 'vitest';
import { PLAIN_COLORS } from '../src/phone.js';
import { applyCommand } from '../src/room.js';
import type { RoomCommand, RoomState } from '../src/types.js';
import { viewFor } from '../src/view.js';
import { fakeHash, makeDeck, makeState } from './fixtures.js';

const deck = makeDeck();
const run = (...commands: RoomCommand[]): RoomState =>
  commands.reduce((s, c) => applyCommand(s, c, { now: 2_000 }).state, makeState(deck));
const goto = (slide: number): RoomCommand => ({ type: 'goto', slide });
const share = (on: boolean): RoomCommand => ({ type: 'share', on });
const blackout = (on: boolean): RoomCommand => ({ type: 'blackout', on });

const PUBLIC_KEYS = [
  'author',
  'blackout',
  'code',
  'deckId',
  'links',
  'linksUntil',
  'maxSlideReached',
  'poll',
  'reactions',
  'shareOn',
  'slide',
  'slides',
  'status',
  'theme',
  'title',
];
const STAGE_KEYS = [
  ...PUBLIC_KEYS,
  'deckImages',
  'plannedMinutes',
  'publicUrl',
  'qrExpanded',
  'startedAt',
  'timerStartedAt',
  'totalSlides',
];

describe('viewFor', () => {
  it('gives each role exactly its fields', () => {
    const state = run(goto(2));
    expect(Object.keys(viewFor('audience', state, deck)).sort()).toEqual([...PUBLIC_KEYS].sort());
    expect(Object.keys(viewFor('screen', state, deck)).sort()).toEqual([...STAGE_KEYS].sort());
    expect(Object.keys(viewFor('remote', state, deck)).sort()).toEqual(
      [...STAGE_KEYS, 'notesBySlide'].sort(),
    );
  });

  it('does not forward unexpected fields of the deck', () => {
    const dirty = {
      ...deck,
      ownerUid: 'owner-1',
      links: deck.links.map((link) => ({ ...link, active: true, clicks: 3 })),
      slides: deck.slides.map((slide) => ({ ...slide, secret: 'x' })),
    };
    for (const role of ['audience', 'screen', 'remote'] as const) {
      const json = JSON.stringify(viewFor(role, run(goto(5)), dirty));
      expect(json).not.toContain('owner-1');
      expect(json).not.toContain('clicks');
      expect(json).not.toContain('secret');
      expect(json).not.toContain('active');
    }
  });

  it('gives the audience only what was reached', () => {
    const view = viewFor('audience', run(goto(3), goto(2)), deck);
    expect(view.slide).toBe(2);
    expect(view.slides.map((s) => s.n)).toEqual([1, 2, 3]);
    expect(view.links.map((l) => l.id)).toEqual(['l1', 'l2', 'l3']);
    const json = JSON.stringify(view);
    expect(json).not.toContain(fakeHash(4, 1280));
    expect(json).not.toContain('SECRET-NOTE');
  });

  it('hides the current slide while sharing is paused', () => {
    const view = viewFor('audience', run(goto(3), share(false), goto(2)), deck);
    expect(view.slides.map((s) => s.h1280)).toEqual([fakeHash(1, 1280), null, fakeHash(3, 1280)]);
    expect(view.slides[1]).toMatchObject({ n: 2, title: 'Slide 2', h1920: null });
  });

  it('keeps withheld slides without images', () => {
    const view = viewFor('audience', run(share(false), goto(4), share(true)), deck);
    expect(view.slides.map((s) => s.h1280 !== null)).toEqual([true, false, false, true]);
  });

  it('gives the audience no image while the screen is black, and all of them again after', () => {
    const dark = viewFor('audience', run(goto(3), blackout(true), goto(4)), deck);
    expect(dark).toMatchObject({ blackout: true, slide: 4 });
    expect(dark.slides.map((s) => s.title)).toEqual(['Slide 1', 'Slide 2', 'Slide 3', 'Slide 4']);
    expect(dark.slides.flatMap((s) => [s.h1280, s.h1920])).toEqual(Array(8).fill(null));
    expect(dark.links).toHaveLength(4);

    const lit = viewFor('audience', run(goto(3), blackout(true), goto(4), blackout(false)), deck);
    expect(lit).toEqual(viewFor('audience', run(goto(4)), deck));
  });

  it('lights up only what sharing allows', () => {
    const paused = run(goto(2), blackout(true), share(false), goto(3), blackout(false));
    expect(viewFor('audience', paused, deck).slides.map((s) => s.h1280 !== null)).toEqual([
      true,
      true,
      false,
    ]);
  });

  it('keeps the images of the remote and the screen while the screen is black', () => {
    for (const role of ['screen', 'remote'] as const) {
      expect(viewFor(role, run(goto(2), blackout(true)), deck).deckImages).toEqual(deck.slides);
    }
  });

  it('gives the screen the whole deck and no notes', () => {
    const view = viewFor('screen', run(share(false), goto(2)), deck);
    expect(view.deckImages).toEqual(deck.slides);
    expect(view.totalSlides).toBe(5);
    expect(JSON.stringify(view)).not.toContain('SECRET-NOTE');
  });

  it('gives the remote the notes', () => {
    expect(viewFor('remote', run(), deck).notesBySlide).toEqual(deck.notes);
  });

  it('keeps the same cut after the end', () => {
    const view = viewFor('audience', run(goto(2), share(false), { type: 'end' }), deck);
    expect(view.status).toBe('ended');
    expect(view.linksUntil).toEqual(expect.any(Number));
    expect(view.slides.map((s) => s.h1280)).toEqual([fakeHash(1, 1280), null]);
    expect(view.links).toHaveLength(2);
  });

  it('offers the slides to take away to the phones alone, and only after the end', () => {
    const open = { ...deck, download: true };
    const over = run(goto(2), { type: 'end' });
    expect(viewFor('audience', over, open).download).toBe(true);
    expect(viewFor('audience', run(goto(2)), open)).not.toHaveProperty('download');
    for (const kept of [deck, { ...deck, download: false }]) {
      expect(viewFor('audience', over, kept)).not.toHaveProperty('download');
    }
    for (const role of ['screen', 'remote'] as const) {
      expect(viewFor(role, over, open)).not.toHaveProperty('download');
    }
    // The permission adds no slide to what the talk had shown.
    expect(viewFor('audience', over, open).slides).toHaveLength(2);
  });

  it('stays under 10 KB with 40 slides and 40 links', () => {
    const big = makeDeck(40, 40);
    const state = applyCommand(makeState(big), goto(40), { now: 2_000 }).state;
    const view = viewFor('audience', state, big);
    expect(view.slides).toHaveLength(40);
    expect(view.links).toHaveLength(40);
    expect(new TextEncoder().encode(JSON.stringify(view)).length).toBeLessThan(10 * 1024);
  });
});

describe('viewFor with a phone layout', () => {
  const words = (n: number) => ({ kind: 'text' as const, title: `WORDS-${n}`, paragraphs: [] });
  const phoneDeck = {
    ...deck,
    phone: {
      layout: 'tiles' as const,
      colors: PLAIN_COLORS,
      slides: { '1': words(1), '3': words(3) },
    },
  };
  const wordsIn = (role: 'audience' | 'screen' | 'remote', state: RoomState) =>
    JSON.stringify(viewFor(role, state, phoneDeck)).match(/WORDS-\d/g) ?? [];

  it('gives the words of the released slides to the phones alone', () => {
    const view = viewFor('audience', run(goto(3)), phoneDeck);
    expect(view.phone).toEqual({ layout: 'tiles', colors: PLAIN_COLORS });
    expect(view.slides.map((slide) => slide.phone?.kind)).toEqual(['text', undefined, 'text']);
    expect(wordsIn('audience', run(goto(2)))).toEqual(['WORDS-1']);
    for (const role of ['screen', 'remote'] as const) {
      expect(viewFor(role, run(goto(3)), phoneDeck)).toEqual(viewFor(role, run(goto(3)), deck));
    }
  });

  it('hides them whenever the image is hidden', () => {
    expect(wordsIn('audience', run(goto(3), blackout(true)))).toEqual([]);
    expect(wordsIn('audience', run(share(false), goto(3)))).toEqual(['WORDS-1']);
    // Shown while sharing was paused: it stays withheld after moving on.
    expect(wordsIn('audience', run(share(false), goto(3), goto(4)))).toEqual(['WORDS-1']);
  });
});
