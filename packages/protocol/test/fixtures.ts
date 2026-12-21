import { createRoomState } from '../src/room.js';
import type { RoomDeck, RoomState } from '../src/types.js';

/** A fake image hash, 32 hex characters (128 bits). */
export function fakeHash(n: number, size: 1280 | 1920): string {
  return `${size === 1280 ? 'a' : 'b'}${String(n).padStart(3, '0')}`.padEnd(32, 'f');
}

export function makeDeck(slides = 5, links = 5): RoomDeck {
  return {
    deckId: 'deck-1',
    title: 'Demo talk',
    author: 'Ada',
    plannedMinutes: 30,
    theme: 'ultravioleta',
    reactions: ['clap', 'heart'],
    slides: Array.from({ length: slides }, (_, i) => ({
      n: i + 1,
      title: `Slide ${i + 1}`,
      w: 1920,
      h: 1080,
      h1280: fakeHash(i + 1, 1280),
      h1920: fakeHash(i + 1, 1920),
    })),
    links: Array.from({ length: links }, (_, i) => ({
      id: `l${i + 1}`,
      slide: (i % slides) + 1,
      label: `Link ${i + 1}`,
      url: `https://example.com/${i + 1}`,
    })),
    notes: { '1': 'SECRET-NOTE opening', '3': 'SECRET-NOTE middle' },
  };
}

export function makeState(deck: RoomDeck = makeDeck(), now = 1_000): RoomState {
  return createRoomState(deck, { code: 'ABCD', publicUrl: 'https://example.com/j/ABCD', now });
}
