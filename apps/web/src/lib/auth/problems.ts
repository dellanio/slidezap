import type { Messages } from '../i18n/panel/pt-BR.ts';

export type AuthProblem = keyof Messages['auth']['problems'] | 'otherMethod';

const PROBLEMS: Record<string, AuthProblem> = {
  // Everything that would tell whether an e-mail has an account reads the same.
  'auth/invalid-credential': 'credentials',
  'auth/invalid-login-credentials': 'credentials',
  'auth/user-not-found': 'credentials',
  'auth/wrong-password': 'credentials',
  // Another Google account was picked when asked to prove it is them.
  'auth/user-mismatch': 'credentials',
  'auth/user-disabled': 'credentials',
  'auth/email-already-in-use': 'emailInUse',
  'auth/weak-password': 'weakPassword',
  'auth/password-does-not-meet-requirements': 'weakPassword',
  'auth/invalid-email': 'badEmail',
  'auth/too-many-requests': 'tooMany',
  'auth/quota-exceeded': 'tooMany',
  'auth/network-request-failed': 'network',
  'auth/popup-blocked': 'popupBlocked',
  'auth/popup-closed-by-user': 'popupClosed',
  'auth/cancelled-popup-request': 'popupClosed',
  'auth/user-cancelled': 'popupClosed',
  'auth/account-exists-with-different-credential': 'otherMethod',
};

/** What to tell the presenter about an error thrown by the Firebase SDK. */
export function authProblem(error: unknown): AuthProblem {
  const code = (error as { code?: unknown } | null)?.code;
  return (typeof code === 'string' && PROBLEMS[code]) || 'unknown';
}

/**
 * Whether a failed password reset may be reported. Any other failure is answered as a success,
 * so that the answer never depends on the e-mail having an account.
 */
export function reportsResetFailure(problem: AuthProblem): boolean {
  return problem === 'tooMany' || problem === 'network';
}
