import { resolve } from '$app/paths';
import { signOut } from '../auth/session.svelte.ts';

/** Signs out and loads the sign-in page anew, so nothing of the account stays in memory. */
export async function signOutAndLeave(): Promise<void> {
  await signOut();
  try {
    sessionStorage.clear();
  } catch {
    // Nothing was kept.
  }
  location.assign(resolve('/entrar'));
}
