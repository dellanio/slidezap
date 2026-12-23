import { resolve } from '$app/paths';

/**
 * Leaves the panel for the sign-in page, and comes back afterwards. It is a full load because only
 * that page has the policy that lets the sign-up check in.
 */
export function toSignIn(mode?: 'conferir'): void {
  const query = new URLSearchParams(mode ? { modo: mode } : {});
  query.set('next', location.pathname + location.search);
  location.replace(`${resolve('/entrar')}?${query}`);
}
