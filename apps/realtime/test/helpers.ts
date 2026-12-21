import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import type { ErrorBody } from '@slidezap/protocol';
import type { Env } from '../src/env.js';
import worker from '../src/index.js';

export const ORIGIN = 'https://slidezap.test';

/** A real (non demo) project without any emulator variable, as in production. */
export function productionEnv(): Env {
  const { FIRESTORE_EMULATOR_HOST: _firestore, FIREBASE_AUTH_EMULATOR_HOST: _auth, ...rest } = env;
  return { ...rest, FIREBASE_PROJECT_ID: 'slidezap' };
}

export async function call(path: string, init?: RequestInit, workerEnv: Env = env) {
  const ctx = createExecutionContext();
  const request = new Request(new URL(path, ORIGIN), init);
  const response = await worker.fetch(request, workerEnv, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

export async function errorCode(response: Response): Promise<string> {
  return (await response.json<ErrorBody>()).error.code;
}
