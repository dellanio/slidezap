import type { ConfigResponse } from '@slidezap/protocol';
import { json } from './respond.js';
import type { Handler } from './router.js';

/** Defaults that apply while there is no `config/app` document. */
export const getConfig: Handler = () =>
  json<ConfigResponse>({ signupMode: 'invite', roomsOpen: true, uploadsOpen: true });
