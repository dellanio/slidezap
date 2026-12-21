import { describe, expect, it } from 'vitest';
import { secondsLeft } from './cooldown.ts';
import { safeNext } from './next.ts';
import { authProblem, reportsResetFailure } from './problems.ts';

describe('sign-in errors', () => {
  it('never tells whether an e-mail has an account', () => {
    for (const code of [
      'auth/invalid-credential',
      'auth/invalid-login-credentials',
      'auth/user-not-found',
      'auth/wrong-password',
      'auth/user-disabled',
    ]) {
      expect(authProblem({ code })).toBe('credentials');
    }
  });

  it('names what the presenter can act on', () => {
    expect(authProblem({ code: 'auth/too-many-requests' })).toBe('tooMany');
    expect(authProblem({ code: 'auth/network-request-failed' })).toBe('network');
    expect(authProblem({ code: 'auth/account-exists-with-different-credential' })).toBe(
      'otherMethod',
    );
    expect(authProblem(new Error('boom'))).toBe('unknown');
    expect(authProblem(null)).toBe('unknown');
  });

  it('answers a password reset the same whatever the account', () => {
    expect(reportsResetFailure(authProblem({ code: 'auth/user-not-found' }))).toBe(false);
    expect(reportsResetFailure(authProblem({ code: 'auth/user-disabled' }))).toBe(false);
    expect(reportsResetFailure(authProblem({ code: 'auth/internal-error' }))).toBe(false);
    expect(reportsResetFailure('network')).toBe(true);
    expect(reportsResetFailure('tooMany')).toBe(true);
  });
});

describe('next address after signing in', () => {
  it('keeps paths of this site', () => {
    expect(safeNext('/app/d/abc?aba=notas')).toBe('/app/d/abc?aba=notas');
    expect(safeNext('/app/s/K7QM-1#x')).toBe('/app/s/K7QM-1#x');
  });

  it.each([
    null,
    '',
    'app',
    'https://evil.example/app',
    '//evil.example',
    '/\\evil.example',
    '/\tevil',
    '/..//evil.example',
    'javascript:alert(1)',
    '/entrar?next=/app',
  ])('falls back for %j', (raw) => {
    expect(safeNext(raw)).toBe('/app');
  });
});

describe('wait before another e-mail', () => {
  it('counts down sixty seconds', () => {
    expect(secondsLeft(null, 1000)).toBe(0);
    expect(secondsLeft(1000, 1000)).toBe(60);
    expect(secondsLeft(1000, 31_500)).toBe(30);
    expect(secondsLeft(1000, 61_000)).toBe(0);
    expect(secondsLeft(1000, 90_000)).toBe(0);
    // A clock that went back never asks for more than the whole wait.
    expect(secondsLeft(500_000, 1000)).toBe(60);
  });
});
