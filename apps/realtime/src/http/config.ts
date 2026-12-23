import type { ConfigResponse } from '@slidezap/protocol';
import { signupSiteKey } from '../auth/signupCheck.js';
import { createDb } from '../db/index.js';
import { cachedQuotaStatus } from '../quota/client.js';
import { json } from './respond.js';
import type { Handler } from './router.js';

/** A spent quota shows only as closed: the numbers behind it stay inside. */
export const getConfig: Handler = async ({ env }) => {
  const config = await createDb(env).config.get();
  const quota = await cachedQuotaStatus(env);
  return json<ConfigResponse>({
    signupMode: config.signupMode,
    signupCheck: signupSiteKey(env),
    roomsOpen: config.roomsOpen && !quota.roomsFull,
    uploadsOpen: config.uploadsOpen && !quota.storageFull,
  });
};
