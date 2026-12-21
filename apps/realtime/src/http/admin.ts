import { adminTakedownSchema } from '@slidezap/protocol/schemas';
import { requireOperator } from '../auth/operator.js';
import { createDb } from '../db/index.js';
import { codeOfRoomId, roomIdForLog } from '../lib/ids.js';
import { roomStub } from '../room/open.js';
import { readJson } from './body.js';
import { HttpError, json } from './respond.js';
import type { Handler } from './router.js';

/**
 * `POST /api/admin/takedown`: ends a talk and erases its links page, at once. Only the Worker
 * can reach the live room, which is why the admin script comes through here.
 */
export const takeDownRoom: Handler = async ({ request, env, log }) => {
  const { roomId } = await readJson(request, adminTakedownSchema);
  await requireOperator(request, env, roomId);
  log.roomId = roomIdForLog(roomId);

  // The page goes first, and does not wait for the database.
  const code = codeOfRoomId(roomId);
  let outcome = null;
  if (code) {
    const stub = roomStub(env, code);
    // Ending first freezes the numbers, so the owner keeps the summary.
    if ((await stub.end(roomId)).ok) {
      const result = await stub.outcome(roomId);
      outcome = result.ok ? result.value : null;
    }
    await stub.destroy(roomId);
  }

  const db = createDb(env);
  const room = await db.rooms.ownerAndCode(roomId);
  if (!room) throw new HttpError('not_found');
  await db.rooms.takeDown(room.ownerUid, roomId, outcome, Date.now());
  return json({ done: true });
};
