import { pairSchema } from '@slidezap/protocol/schemas';
import * as v from 'valibot';
import { roomCookie } from '../lib/cookies.js';
import { roomStub } from '../room/open.js';
import { readJson } from './body.js';
import { HttpError } from './respond.js';
import { countMiss, unwrap } from './room.js';
import type { Handler } from './router.js';

/** `POST /api/pair`: trades a PIN or QR secret for the room cookie. */
export const pairDevice: Handler = async ({ request, env }) => {
  const body = await readJson(request, v.unknown());
  const parsed = v.safeParse(pairSchema, body);
  if (!parsed.success) {
    // A code that cannot exist is a miss, like any other unknown code.
    const badCode =
      v.is(v.looseObject({ code: v.string() }), body) &&
      parsed.issues.some((issue) => issue.path?.[0]?.key === 'code');
    if (!badCode) throw new HttpError('invalid_input', 'body does not match the expected shape');
    await countMiss(request, env);
    throw new HttpError('not_found');
  }

  const { code, kind, secret } = parsed.output;
  const { token } = await unwrap(await roomStub(env, code).pair(kind, secret), request, env);
  return new Response(null, {
    status: 204,
    headers: { 'Set-Cookie': roomCookie(kind, code, token, env.APP_ORIGIN) },
  });
};
