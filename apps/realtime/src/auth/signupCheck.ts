/*
 * Cloudflare Turnstile: the check that whoever opens an account is a person. It is made here, where
 * the account is created, because Firebase signs anybody up from the browser.
 */
import { SIGNUP_ACTION } from '@slidezap/protocol';
import { isDemoProject, type Env } from '../env.js';
import { HttpError } from '../http/respond.js';

const VERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const TIMEOUT_MS = 10_000;

interface Answer {
  success?: boolean;
  action?: string;
  hostname?: string;
  metadata?: { result_with_testing_key?: boolean };
}

/** The public key of the widget, or null while the check is off. */
export function signupSiteKey(env: Env): string | null {
  return (env.TURNSTILE_SECRET && env.TURNSTILE_SITE_KEY) || null;
}

/** Spends the token: each one is good for one question. */
export async function passesSignupCheck(env: Env, token: string): Promise<boolean> {
  let answer: Answer;
  try {
    const response = await fetch(VERIFY, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        secret: env.TURNSTILE_SECRET ?? '',
        response: token,
      }).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`siteverify answered ${response.status}`);
    answer = await response.json();
  } catch {
    // No answer is not a yes.
    throw new HttpError('unavailable');
  }

  if (answer.success !== true) return false;
  // Cloudflare's test keys approve anything and say nothing about where the token was made.
  if (isDemoProject(env) && answer.metadata?.result_with_testing_key === true) return true;
  return answer.action === SIGNUP_ACTION && answer.hostname === new URL(env.APP_ORIGIN).hostname;
}
