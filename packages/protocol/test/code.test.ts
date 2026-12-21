import { describe, expect, it } from 'vitest';
import { CODE_ALPHABET, CODE_LENGTH, parseCode, randomCode } from '../src/code.js';

/** Hands out the given bytes in order. */
function source(...bytes: number[]) {
  return (n: number) => Uint8Array.from(bytes.splice(0, n));
}

describe('alphabet', () => {
  it('has 31 characters and no look-alikes', () => {
    expect(CODE_ALPHABET).toHaveLength(31);
    expect(new Set(CODE_ALPHABET).size).toBe(31);
    expect(CODE_ALPHABET).not.toMatch(/[0O1IL]/);
    expect(CODE_LENGTH).toBe(4);
  });
});

describe('randomCode', () => {
  it('maps bytes onto the alphabet', () => {
    expect(randomCode(source(0, 1, 30, 31))).toBe('AB9A');
  });

  it('redraws the bytes that would bias the result', () => {
    expect(randomCode(source(248, 255, 0, 249, 1, 2, 3))).toBe('ABCD');
  });

  it('gives every character the same share of byte values', () => {
    const counts = new Map<string, number>();
    for (let byte = 0; byte < 248; byte++) {
      const char = randomCode((n) => new Uint8Array(n).fill(byte)).charAt(0);
      counts.set(char, (counts.get(char) ?? 0) + 1);
    }
    expect(counts.size).toBe(31);
    expect(new Set(counts.values())).toEqual(new Set([8]));
  });
});

describe('parseCode', () => {
  it('accepts lower case and surrounding spaces', () => {
    expect(parseCode('  ab2z \n')).toEqual({ ok: true, code: 'AB2Z' });
  });

  it.each(['0', 'o', 'O', '1', 'i', 'L'])('warns about the look-alike %s', (char) => {
    expect(parseCode(`AB${char}D`)).toEqual({
      ok: false,
      reason: 'ambiguous',
      char: char.toUpperCase(),
    });
  });

  it('refuses other characters and wrong lengths', () => {
    expect(parseCode('AB-D')).toEqual({ ok: false, reason: 'invalid', char: '-' });
    expect(parseCode('AB D')).toEqual({ ok: false, reason: 'invalid', char: ' ' });
    expect(parseCode('ABſD')).toEqual({ ok: false, reason: 'invalid', char: 'ſ' });
    expect(parseCode('ABC')).toEqual({ ok: false, reason: 'length' });
    expect(parseCode('ABCDE')).toEqual({ ok: false, reason: 'length' });
    expect(parseCode('')).toEqual({ ok: false, reason: 'length' });
  });
});
