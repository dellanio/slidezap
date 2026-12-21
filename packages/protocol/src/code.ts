/** A–Z and 2–9 without the look-alikes 0, O, 1, I and L. */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 4;

const AMBIGUOUS = '0O1IL';
/** Bytes from here up would favour the first letters of the alphabet, so they are redrawn. */
const BYTE_LIMIT = 256 - (256 % CODE_ALPHABET.length);

export function randomCode(randomBytes: (n: number) => Uint8Array): string {
  let code = '';
  while (code.length < CODE_LENGTH) {
    for (const byte of randomBytes(CODE_LENGTH - code.length)) {
      if (byte < BYTE_LIMIT && code.length < CODE_LENGTH) {
        code += CODE_ALPHABET.charAt(byte % CODE_ALPHABET.length);
      }
    }
  }
  return code;
}

export type ParsedCode =
  | { ok: true; code: string }
  | { ok: false; reason: 'length' | 'ambiguous' | 'invalid'; char?: string };

/** Characters are checked before the length, so a look-alike is reported as soon as it is typed. */
export function parseCode(raw: string): ParsedCode {
  // ASCII only: full Unicode upper-casing would turn some foreign letters into valid ones.
  const code = raw.trim().replace(/[a-z]/g, (letter) => letter.toUpperCase());
  for (const char of code) {
    if (AMBIGUOUS.includes(char)) return { ok: false, reason: 'ambiguous', char };
    if (!CODE_ALPHABET.includes(char)) return { ok: false, reason: 'invalid', char };
  }
  return code.length === CODE_LENGTH ? { ok: true, code } : { ok: false, reason: 'length' };
}
