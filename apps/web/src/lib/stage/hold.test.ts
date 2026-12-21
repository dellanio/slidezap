import { describe, expect, it } from 'vitest';
import { clampSlide, holdAt, settleHold } from './hold.ts';

describe('held slide', () => {
  it('stays until the room reaches it, through the slides in between', () => {
    const hold = holdAt(holdAt(null, 5, 6), 5, 7);
    expect(settleHold(hold, 5)).toBe(hold);
    expect(settleHold(hold, 6)).toBe(hold);
    expect(settleHold(hold, 7)).toBeNull();
  });

  it('gives way when the room is moved somewhere else', () => {
    const hold = holdAt(null, 5, 6);
    expect(settleHold(hold, 2)).toBeNull();
    expect(settleHold(hold, 9)).toBeNull();
    expect(settleHold(null, 3)).toBeNull();
  });

  it('keeps the slide inside the deck', () => {
    expect(clampSlide(0, 10)).toBe(1);
    expect(clampSlide(11, 10)).toBe(10);
  });
});
