/*
 * Who may act as the operator. The admin script signs a short-lived token with the same service
 * account key the Worker holds, so there is no second secret to keep.
 */
import { exportJWK, importJWK, importPKCS8, jwtVerify } from 'jose';
import { isEmulated, type Env } from '../env.js';
import { HttpError } from '../http/respond.js';

const BEARER = /^Bearer ([A-Za-z0-9_.-]+)$/;
const MAX_AGE = '5 minutes';

export const operatorAudience = (env: Env) => `${env.APP_ORIGIN}/api/admin`;

/** The public half of the service account key. */
async function publicKey(privatePem: string) {
  const { kty, n, e } = await exportJWK(
    await importPKCS8(privatePem, 'RS256', { extractable: true }),
  );
  return importJWK({ kty, n, e }, 'RS256');
}

/**
 * The token names what it was made for, a room id or `deck:<id>`, so it cannot be used on
 * anything else.
 */
export async function requireOperator(request: Request, env: Env, target: string): Promise<void> {
  const refused = new HttpError('unauthenticated', 'invalid operator token');
  const token = BEARER.exec(request.headers.get('authorization') ?? '')?.[1];
  if (!token) throw refused;
  // The emulators have no service account; they take this in its place, as Firestore does.
  if (isEmulated(env) && token === 'owner') return;
  if (!env.FIREBASE_SERVICE_ACCOUNT) throw refused;
  try {
    const account = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT) as {
      client_email: string;
      private_key: string;
    };
    const { payload } = await jwtVerify(token, await publicKey(account.private_key), {
      algorithms: ['RS256'],
      issuer: account.client_email,
      audience: operatorAudience(env),
      maxTokenAge: MAX_AGE,
    });
    if (payload['room'] !== target) throw refused;
  } catch {
    throw refused;
  }
}
