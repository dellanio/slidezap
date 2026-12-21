import { describe, expect, it } from 'vitest';
import { addBurst, land, MAX_FLYING, noReactions } from './flying.ts';

const random = () => 0.5;

describe('floating reactions', () => {
  it('draws one icon for each reaction', () => {
    const { items, extra } = addBurst(noReactions, { clap: 2, heart: 1 }, { random });
    expect(items.map((item) => item.kind)).toEqual(['clap', 'clap', 'heart']);
    expect(new Set(items.map((item) => item.id)).size).toBe(3);
    expect(extra).toBe(0);
  });

  it('never has more than the limit on the screen and counts the rest', () => {
    const first = addBurst(noReactions, { clap: 20 }, { random });
    const second = addBurst(first, { heart: 180 }, { random });
    expect(second.items).toHaveLength(MAX_FLYING);
    expect(second.extra).toBe(200 - MAX_FLYING);
  });

  it('drops the counter with the last icon', () => {
    let floating = addBurst(noReactions, { clap: 30 }, { random, max: 2 });
    floating = land(floating, 1);
    expect(floating.extra).toBe(28);
    floating = land(floating, 2);
    expect(floating).toMatchObject({ items: [], extra: 0 });
  });
});
