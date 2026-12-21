/* Who is calling a panel route, and whether that account may act. */
import { verifyIdToken, type IdTokenUser } from '../auth/idToken.js';
import { createDb, type Db } from '../db/index.js';
import { assertActive, type Account } from '../db/users.js';
import { HttpError } from './respond.js';
import type { RouteContext } from './router.js';

const BEARER = /^Bearer ([A-Za-z0-9_.-]+)$/;

export interface UserOptions {
  /** Image uploads come in hundreds and are not counted. */
  rateLimit?: boolean;
}

export async function requireUser(
  { request, env }: RouteContext,
  { rateLimit = true }: UserOptions = {},
): Promise<IdTokenUser> {
  const token = BEARER.exec(request.headers.get('authorization') ?? '')?.[1];
  if (!token) throw new HttpError('unauthenticated');
  const user = await verifyIdToken(token, env);
  if (rateLimit) {
    const { success } = await env.API_LIMIT.limit({ key: user.uid });
    if (!success) throw new HttpError('rate_limited');
  }
  return user;
}

export async function requireActive(
  context: RouteContext,
  options?: UserOptions,
): Promise<{ user: IdTokenUser; account: Account; db: Db }> {
  const user = await requireUser(context, options);
  const db = createDb(context.env);
  return { user, db, account: assertActive(await db.users.get(user.uid)) };
}

const DOCUMENT_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** An id taken from the path. Anything else could name a different document, so it is unknown. */
export function pathId({ params }: RouteContext): string {
  const id = params['id'] ?? '';
  if (!DOCUMENT_ID.test(id)) throw new HttpError('not_found');
  return id;
}

export const noContent = () => new Response(null, { status: 204 });
