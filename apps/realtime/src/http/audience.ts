/* The HTTP fallback of the audience, for networks that block WebSockets. */
import type { AudienceStateResponse } from '@slidezap/protocol';
import { httpClickSchema, httpReactSchema, httpVoteSchema } from '@slidezap/protocol/schemas';
import { readJson } from './body.js';
import { HttpError, json } from './respond.js';
import { findRoom, unwrap } from './room.js';
import type { Handler } from './router.js';

const PID = /^[0-9a-f]{32}$/;
const SINCE = /^\d{1,15}$/;

function queryValue(url: URL, name: string, shape: RegExp): string | null {
  const value = url.searchParams.get(name);
  if (value !== null && !shape.test(value)) {
    throw new HttpError('invalid_input', `invalid ${name}`);
  }
  return value;
}

const done = () => new Response(null, { status: 204 });

export const getState: Handler = async ({ request, url, env, params }) => {
  const room = await findRoom(params['code'] ?? '', request, env);
  const pid = queryValue(url, 'pid', PID);
  const since = queryValue(url, 'since', SINCE);
  const snapshot = await unwrap(
    await room.audienceState(pid, since === null ? null : Number(since)),
    request,
    env,
  );
  if (!snapshot) return new Response(null, { status: 304 });
  return json<AudienceStateResponse>(snapshot);
};

export const postVote: Handler = async ({ request, env, params }) => {
  const room = await findRoom(params['code'] ?? '', request, env);
  const { pid, choice } = await readJson(request, httpVoteSchema);
  await unwrap(await room.audienceVote(pid, choice), request, env);
  return done();
};

export const postReact: Handler = async ({ request, env, params }) => {
  const room = await findRoom(params['code'] ?? '', request, env);
  const { pid, kind, count } = await readJson(request, httpReactSchema);
  await unwrap(await room.audienceReact(pid, kind, count), request, env);
  return done();
};

export const postClick: Handler = async ({ request, env, params }) => {
  const room = await findRoom(params['code'] ?? '', request, env);
  const { pid, linkId } = await readJson(request, httpClickSchema);
  await unwrap(await room.audienceClick(pid, linkId), request, env);
  return done();
};
