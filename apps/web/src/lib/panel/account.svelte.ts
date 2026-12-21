/** What the panel knows about the account, shared by its pages. */
import type { ConfigResponse, MeResponse } from '@slidezap/protocol';
import { api } from '../api/index.ts';

let me = $state.raw<MeResponse | null>(null);
let config = $state.raw<ConfigResponse | null>(null);

export const account = {
  get me(): MeResponse | null {
    return me;
  },
  get config(): ConfigResponse | null {
    return config;
  },
};

/** Asks again; the switches of the service are only for messages, so they may be missing. */
export async function loadAccount(): Promise<MeResponse> {
  const [next, switches] = await Promise.all([api.me(), api.config().catch(() => null)]);
  me = next;
  config = switches;
  return next;
}

export function clearAccount(): void {
  me = null;
  config = null;
}
