import { describe, expect, it } from 'vitest';
import { formatPin, pinCaret, pinDigits, typedCode, typingProblem } from './pin.ts';

describe('PIN field', () => {
  it('groups the digits and accepts what is pasted', () => {
    expect(formatPin('482917')).toBe('482 917');
    expect(formatPin('482 917')).toBe('482 917');
    expect(formatPin('PIN: 482-917 ')).toBe('482 917');
    expect(formatPin('482')).toBe('482');
    expect(formatPin('48291734')).toBe('482 917');
    expect(pinDigits('482 917')).toBe('482917');
  });

  it('keeps the caret behind the same digits', () => {
    expect(pinCaret('4829', 4)).toBe(5);
    expect(pinCaret('482 917', 2)).toBe(2);
    expect(pinCaret('482 917', 5)).toBe(5);
  });
});

describe('code field', () => {
  it('takes lower case, spaces and a pasted address', () => {
    expect(typedCode('k7qm')).toBe('K7QM');
    expect(typedCode(' k7 qm ')).toBe('K7QM');
    expect(typedCode('https://example.test/j/k7qm')).toBe('K7QM');
  });

  it('warns about look-alikes while typing, not about the length', () => {
    expect(typingProblem('K0')).toBe('ambiguous');
    expect(typingProblem('K-')).toBe('invalid');
    expect(typingProblem('K7')).toBeNull();
    expect(typingProblem('K7QM')).toBeNull();
  });
});
