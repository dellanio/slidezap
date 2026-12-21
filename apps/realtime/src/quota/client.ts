/* The Worker's side of the quota object. Counting must never take the service down with it. */
import type { Env } from '../env.js';
import type { QuotaStatus } from './QuotaDO.js';

const TTL_MS = 60_000;
const OPEN: QuotaStatus = { roomsFull: false, storageFull: false };

export const quotaStub = (env: Env) => env.QUOTA.get(env.QUOTA.idFromName('global'));

/** Fresh, for the calls that start something. Unknown counts as room to spare. */
export async function quotaStatus(env: Env): Promise<QuotaStatus> {
  try {
    return await quotaStub(env).status();
  } catch {
    return OPEN;
  }
}

let cached: { value: QuotaStatus; until: number } | null = null;

export function clearQuotaCache(): void {
  cached = null;
}

/** For `/api/config`, which anyone may call as often as they like. */
export async function cachedQuotaStatus(env: Env): Promise<QuotaStatus> {
  if (cached && Date.now() < cached.until) return cached.value;
  const value = await quotaStatus(env);
  cached = { value, until: Date.now() + TTL_MS };
  return value;
}
