import { describe, expect, it } from 'vitest';
import { keyAction, type KeyPress } from './keys.ts';

const key = (name: string, extra: Partial<KeyPress> = {}): KeyPress => ({
  key: name,
  repeat: false,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...extra,
});

describe('keys', () => {
  it.each([
    ['ArrowRight', 'next'],
    [' ', 'next'],
    ['PageDown', 'next'],
    ['ArrowLeft', 'prev'],
    ['PageUp', 'prev'],
    ['Home', 'first'],
    ['End', 'last'],
    ['b', 'blackout'],
    ['B', 'blackout'],
    ['.', 'blackout'],
    ['f', 'fullscreen'],
    ['r', 'timerReset'],
    ['t', 'theme'],
    ['T', 'theme'],
  ])('%s: %s', (name, action) => {
    expect(keyAction(key(name))).toBe(action);
  });

  it('ignores a held key, any modifier and other keys', () => {
    expect(keyAction(key('ArrowRight', { repeat: true }))).toBeNull();
    for (const modifier of ['ctrlKey', 'metaKey', 'altKey', 'shiftKey'] as const) {
      expect(keyAction(key('r', { [modifier]: true }))).toBeNull();
    }
    expect(keyAction(key('Enter'))).toBeNull();
    expect(keyAction(key('constructor'))).toBeNull();
  });
});
