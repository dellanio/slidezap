import { describe, expect, it } from 'vitest';
import { tapFilter } from './tap.ts';

describe('double tap', () => {
  it('counts once under 150 ms', () => {
    const accept = tapFilter();
    expect(accept('next', 1000)).toBe(true);
    expect(accept('next', 1100)).toBe(false);
    expect(accept('next', 1250)).toBe(true);
    expect(accept('next', 1400)).toBe(true);
  });

  it('keeps each control apart', () => {
    const accept = tapFilter();
    expect(accept('next', 1000)).toBe(true);
    expect(accept('prev', 1010)).toBe(true);
  });
});
