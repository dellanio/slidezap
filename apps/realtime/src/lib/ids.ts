import { parseCode } from '@slidezap/protocol';
import { randomBytes } from './crypto.js';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const LENGTH = 22;
const BYTE_LIMIT = 256 - (256 % ALPHABET.length);

/** Letters and digits only, with more than 128 random bits. */
export function randomId(): string {
  let id = '';
  while (id.length < LENGTH) {
    for (const byte of randomBytes(LENGTH - id.length)) {
      if (byte < BYTE_LIMIT) id += ALPHABET.charAt(byte % ALPHABET.length);
    }
  }
  return id;
}

/*
 * A room id starts with the room code. It tells where the live room is without asking the
 * database, so a talk can be ended while the database is down.
 */
export const roomIdFor = (code: string) => code + randomId();

export function codeOfRoomId(roomId: string): string | null {
  const parsed = parseCode(roomId.slice(0, 4));
  return parsed.ok ? parsed.code : null;
}

/** The room id without its code, which gives access to the talk and stays out of the logs. */
export const roomIdForLog = (roomId: string) => roomId.slice(4);
