import { adminTakedownSchema } from '@slidezap/protocol/schemas';
import * as v from 'valibot';
import { requireOperator } from '../auth/operator.js';
import { createDb, type Db } from '../db/index.js';
import type { Env } from '../env.js';
import { codeOfRoomId, roomIdForLog } from '../lib/ids.js';
import { settlePurge } from '../retention/decks.js';
import { roomStub } from '../room/open.js';
import { readJson } from './body.js';
import { HttpError, json } from './respond.js';
import type { Handler } from './router.js';

/** One talk, or one presentation. */
const takedownSchema = v.union([
  adminTakedownSchema,
  v.strictObject({ deckId: v.pipe(v.string(), v.regex(/^[A-Za-z0-9_-]{1,64}$/)) }),
]);

/** `pending`: recorded, and left for the daily job. `none`: there was no presentation left. */
type Images = 'erased' | 'pending' | 'none';

/**
 * Erases the slide images of a presentation. Its links and notes stay, so the owner can send the
 * PDF again if the takedown was a mistake.
 */
async function eraseImages(env: Env, db: Db, deckId: string): Promise<Images> {
  if (!(await db.retention.takeImagesDown(deckId, Date.now()))) return 'none';
  try {
    await settlePurge(env, db, deckId);
    return 'erased';
  } catch {
    return 'pending';
  }
}

/**
 * `POST /api/admin/takedown`: ends a talk, erases its links page and the slide images, at once.
 * Given a presentation instead, erases its images. Only the Worker can reach the live room and
 * the images, which is why the admin script comes through here.
 */
export const takeDown: Handler = async ({ request, env, log }) => {
  const target = await readJson(request, takedownSchema);
  if ('deckId' in target) {
    // The colon is in no room id, so a token made for one kind of target never fits the other.
    await requireOperator(request, env, `deck:${target.deckId}`);
    const images = await eraseImages(env, createDb(env), target.deckId);
    if (images === 'none') throw new HttpError('not_found');
    return json({ done: true, images });
  }

  const { roomId } = target;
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
  const room = await db.rooms.forOperator(roomId);
  if (!room) throw new HttpError('not_found');
  await db.rooms.takeDown(room.ownerUid, roomId, outcome, Date.now());
  return json({ done: true, images: await eraseImages(env, db, room.deckId) });
};
