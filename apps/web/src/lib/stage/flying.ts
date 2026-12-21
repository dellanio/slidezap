/** Reactions floating up the side of the big screen. */
import { REACTION_KINDS, type ReactionCounts, type ReactionKind } from '@slidezap/protocol';

export const MAX_FLYING = 24;
/** The reactions of one burst start at different moments, so they do not climb as one blob. */
const SPREAD_MS = 1500;

export interface Flying {
  id: number;
  kind: ReactionKind;
  /** Horizontal position in the lane, from 0 to 1. */
  x: number;
  delay: number;
}

export interface Floating {
  items: Flying[];
  /** Reactions that did not get an icon of their own. */
  extra: number;
  nextId: number;
}

export const noReactions: Floating = { items: [], extra: 0, nextId: 1 };

export function addBurst(
  floating: Floating,
  counts: ReactionCounts,
  { random = Math.random, max = MAX_FLYING }: { random?: () => number; max?: number } = {},
): Floating {
  const items = [...floating.items];
  let { extra, nextId } = floating;
  for (const kind of REACTION_KINDS) {
    const count = counts[kind] ?? 0;
    const drawn = Math.min(count, Math.max(0, max - items.length));
    for (let i = 0; i < drawn; i += 1) {
      items.push({ id: nextId++, kind, x: random(), delay: Math.round(random() * SPREAD_MS) });
    }
    extra += count - drawn;
  }
  return { items, extra, nextId };
}

/** One icon reached the top. The counter goes away with the last one. */
export function land(floating: Floating, id: number): Floating {
  const items = floating.items.filter((item) => item.id !== id);
  return { ...floating, items, extra: items.length > 0 ? floating.extra : 0 };
}
