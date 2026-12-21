import type { ConfigResponse } from '@slidezap/protocol';
import { createDb } from '../db/index.js';
import { json } from './respond.js';
import type { Handler } from './router.js';

export const getConfig: Handler = async ({ env }) =>
  json<ConfigResponse>(await createDb(env).config.get());
