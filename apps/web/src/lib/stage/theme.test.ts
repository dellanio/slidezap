import { afterEach, describe, expect, it, vi } from 'vitest';
import { chooseTheme, chosenTheme, lastTheme, otherTheme, rememberTheme } from './theme.ts';

function storage(): Storage {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  } as Storage;
}

afterEach(() => vi.unstubAllGlobals());

describe('the theme of the big screen', () => {
  it('keeps the choice of each room and the last one shown', () => {
    vi.stubGlobal('sessionStorage', storage());
    vi.stubGlobal('localStorage', storage());
    expect(chosenTheme('ABCD')).toBeNull();
    expect(lastTheme()).toBe('ultravioleta');
    chooseTheme('ABCD', 'escura');
    rememberTheme('escura');
    expect(chosenTheme('ABCD')).toBe('escura');
    expect(chosenTheme('WXYZ')).toBeNull();
    expect(lastTheme()).toBe('escura');
  });

  it('ignores what it did not write and lives without storage', () => {
    const odd = storage();
    odd.setItem('slidezap-screen-theme', 'neon');
    vi.stubGlobal('localStorage', odd);
    expect(lastTheme()).toBe('ultravioleta');
    vi.stubGlobal('sessionStorage', undefined);
    expect(() => chooseTheme('ABCD', 'escura')).not.toThrow();
    expect(chosenTheme('ABCD')).toBeNull();
  });

  it('swaps between the two', () => {
    expect(otherTheme('escura')).toBe('ultravioleta');
    expect(otherTheme('ultravioleta')).toBe('escura');
    expect(otherTheme(undefined)).toBe('escura');
  });
});
