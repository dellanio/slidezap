/*
 * Somebody opening accounts in bulk. Whoever runs the site hears of it while it happens, and decides:
 * nothing is closed by itself, or a handful of fake accounts would be enough to shut sign-up.
 */
import type { Env } from '../env.js';
import { logSignups } from '../lib/log.js';
import { quotaStub } from '../quota/client.js';

const TIMEOUT_MS = 10_000;

const message = (site: string, lastHour: number) =>
  `SlideZap (${site}): ${lastHour} contas novas na última hora. ` +
  'Se não era para tanta gente chegar, feche o cadastro com "admin.mjs signup invite".';

/** The address may carry a key, so neither it nor the error that names it is ever logged. */
async function tell(env: Env, lastHour: number): Promise<boolean> {
  if (!env.ALERT_WEBHOOK_URL) return false;
  try {
    const response = await fetch(env.ALERT_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: message(new URL(env.APP_ORIGIN).hostname, lastHour) }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/** Runs after the answer: counting must never stand between a person and the account. */
export async function signupOpened(env: Env): Promise<void> {
  const lastHour = await quotaStub(env)
    .addSignup()
    .catch(() => null);
  if (lastHour !== null) logSignups({ lastHour, sent: await tell(env, lastHour) });
}
