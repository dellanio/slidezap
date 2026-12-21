import type { Db } from '../db/index.js';
import type { Env } from '../env.js';
import { roomStub } from './open.js';

/**
 * The account still points at a live room until the summary is written. When the room itself
 * says the talk is over, or is no longer there, the database is corrected right away.
 */
export async function settleRoom(env: Env, db: Db, uid: string, roomId: string): Promise<void> {
  const room = await db.rooms.find(uid, roomId);
  let outcome = null;
  if (room?.status === 'live') {
    const result = await roomStub(env, room.code).outcome(roomId);
    if (result.ok) {
      if (!result.value) return;
      outcome = result.value;
    }
  }
  await db.rooms.end(uid, roomId, outcome, Date.now());
}
