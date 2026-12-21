import { parseCode } from '@slidezap/protocol';
import type { Env } from '../env.js';
import { roomStub } from '../room/open.js';
import type { Result } from '../room/rpc.js';
import { HttpError } from './respond.js';

/**
 * Counts a code that does not exist against the caller's address. Only misses count: a whole
 * event shares one address, and a valid code is never held back.
 */
export async function countMiss(request: Request, env: Env): Promise<void> {
  const key = request.headers.get('cf-connecting-ip') ?? 'unknown';
  const { success } = await env.MISS_LIMIT.limit({ key });
  if (!success) throw new HttpError('rate_limited');
}

/** The value of a room call, or the error it stands for. */
export async function unwrap<T>(result: Result<T>, request: Request, env: Env): Promise<T> {
  if (result.ok) return result.value;
  if (result.code === 'not_found') await countMiss(request, env);
  throw new HttpError(result.code);
}

/** The room behind a code typed by someone. A malformed code is as unknown as a wrong one. */
export async function findRoom(raw: string, request: Request, env: Env) {
  const parsed = parseCode(raw);
  if (!parsed.ok) {
    await countMiss(request, env);
    throw new HttpError('not_found');
  }
  return roomStub(env, parsed.code);
}
