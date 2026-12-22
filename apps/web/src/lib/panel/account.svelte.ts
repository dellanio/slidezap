/** What the panel knows about the account, shared by its pages. */
import type { ConfigResponse, MeResponse } from '@slidezap/protocol';
import { api, ApiError, leaveForDeletion } from '../api/index.ts';
import { session } from '../auth/session.svelte.ts';
import { deletionPending } from './deletion.ts';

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
  if (session.user && deletionPending(session.user.uid)) {
    leaveForDeletion();
    throw new ApiError('account_deleting', 410);
  }
  const [next, switches] = await Promise.all([api.me(), api.config().catch(() => null)]);
  me = next;
  config = switches;
  return next;
}

export function clearAccount(): void {
  me = null;
  config = null;
}
