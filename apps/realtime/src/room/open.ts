import { randomCode, type RoomDeck } from '@slidezap/protocol';
import type { Env } from '../env.js';
import { randomBytes } from '../lib/crypto.js';
import type { Result } from './rpc.js';

const ATTEMPTS = 5;

/** Every access goes through here, so a room is born close to its audience. */
export function roomStub(env: Env, code: string) {
  return env.ROOM.get(env.ROOM.idFromName(code), { locationHint: 'sam' });
}

export interface OpenRoomInput {
  /** A function when the id depends on the code drawn. */
  roomId: string | ((code: string) => string);
  ownerUid: string;
  deck: RoomDeck;
}

export interface OpenedRoom {
  roomId: string;
  code: string;
  audienceUrl: string;
}

/** Draws codes until one is free. The room itself decides whether a code is taken. */
export async function openRoom(
  env: Env,
  input: OpenRoomInput,
  draw: () => string = () => randomCode(randomBytes),
): Promise<Result<OpenedRoom>> {
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const code = draw();
    const audienceUrl = `${env.APP_ORIGIN}/j/${code}`;
    const roomId = typeof input.roomId === 'function' ? input.roomId(code) : input.roomId;
    const created = await roomStub(env, code).create({
      ...input,
      roomId,
      code,
      publicUrl: audienceUrl,
    });
    if (created.ok) return { ok: true, value: { roomId, code, audienceUrl } };
    if (created.code !== 'conflict') return created;
  }
  return { ok: false, code: 'unavailable' };
}
