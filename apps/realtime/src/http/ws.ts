import { CLOSE, parseCode } from '@slidezap/protocol';
import { roomStub } from '../room/open.js';
import { MISS_HEADER } from '../room/RoomDO.js';
import { rejectSocket } from '../room/sockets.js';
import { errorResponse } from './respond.js';
import { countMiss } from './room.js';
import type { Handler } from './router.js';

const ROLES = new Set(['audience', 'screen', 'remote']);

/** `GET /ws/:code/:role`. The room checks the token; `Origin` is checked here. */
export const connectSocket: Handler = async ({ request, env, params }) => {
  const upgrade = request.headers.get('upgrade')?.toLowerCase();
  if (upgrade !== 'websocket' || !ROLES.has(params['role'] ?? '')) {
    return errorResponse('not_found');
  }
  if (request.headers.get('origin') !== env.APP_ORIGIN) return errorResponse('forbidden');

  const parsed = parseCode(params['code'] ?? '');
  if (!parsed.ok) {
    await countMiss(request, env);
    return rejectSocket(CLOSE.notFound);
  }

  // The room is addressed by the normalized code, whatever was typed.
  const response = await roomStub(env, parsed.code).fetch(request);
  if (!response.headers.has(MISS_HEADER)) return response;
  await countMiss(request, env);
  const answer = new Response(null, response);
  answer.headers.delete(MISS_HEADER);
  return answer;
};
