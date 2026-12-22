import { flagSchema } from '@slidezap/protocol/schemas';
import { createDb } from '../db/index.js';
import { randomId, roomIdForLog } from '../lib/ids.js';
import { readJson } from './body.js';
import { HttpError } from './respond.js';
import { findRoom, unwrap } from './room.js';
import type { Handler } from './router.js';

/**
 * `POST /api/j/:code/flag`: the public reports a talk. The address only feeds the rate limiter
 * and is not kept; the answer is the same whatever is done with the report.
 */
export const postFlag: Handler = async ({ request, env, params, log }) => {
  const key = request.headers.get('cf-connecting-ip') ?? 'unknown';
  if (!(await env.FLAG_LIMIT.limit({ key })).success) throw new HttpError('rate_limited');

  const room = await findRoom(params['code'] ?? '', request, env);
  const { reason, details } = await readJson(request, flagSchema);
  const target = await unwrap(await room.flag(reason), request, env);
  if (target) {
    log.roomId = roomIdForLog(target.roomId);
    const report = { ...target, reason, details: details?.trim() ?? '' };
    await createDb(env).reports.create(randomId(), report, Date.now());
  }
  return new Response(null, { status: 204 });
};
