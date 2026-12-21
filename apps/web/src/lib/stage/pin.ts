/** Formatting of the two things typed to open the big screen. */
import { CODE_LENGTH, parseCode, type ParsedCode } from '@slidezap/protocol';

export const PIN_LENGTH = 6;

export function pinDigits(value: string): string {
  return value.replace(/\D/g, '').slice(0, PIN_LENGTH);
}

/** `482917` reads as `482 917`. Anything that is not a digit is dropped, so pasting works. */
export function formatPin(value: string): string {
  const digits = pinDigits(value);
  return digits.length > 3 ? `${digits.slice(0, 3)} ${digits.slice(3)}` : digits;
}

/** Where the caret lands after the field is formatted: behind the same number of digits. */
export function pinCaret(value: string, caret: number): number {
  const before = pinDigits(value.slice(0, caret)).length;
  return before > 3 ? before + 1 : before;
}

/** Upper case and no spaces; a pasted address keeps only the code at its end. */
export function typedCode(value: string): string {
  const compact = value.replace(/\s/g, '');
  const tail = compact.slice(compact.lastIndexOf('/') + 1);
  return tail.slice(0, CODE_LENGTH).replace(/[a-z]/g, (letter) => letter.toUpperCase());
}

/** What is worth saying while the code is still being typed: the length is not. */
export function typingProblem(code: string): 'ambiguous' | 'invalid' | null {
  const parsed: ParsedCode = parseCode(code);
  return parsed.ok || parsed.reason === 'length' ? null : parsed.reason;
}
