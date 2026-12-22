/** The API as the signed-in presenter. */
import { resolve } from '$app/paths';
import { idToken, signOut } from '../auth/session.svelte.ts';
import { errors } from '../i18n/errors/index.ts';
import { ApiError, createApi } from './client.ts';

export { ApiError };
export type { Api } from './client.ts';

export const api = createApi({
  token: () => idToken(),
  // Signing out sends the panel's guard to the sign-in page.
  unauthenticated: () => void signOut(),
  accountDeleting: () => leaveForDeletion(),
});

/** Whatever screen found out, the account page is where the deletion is finished. */
export function leaveForDeletion(): void {
  const account = resolve('/app/conta');
  // A full load stops whatever the screen was still doing with the account.
  if (location.pathname !== account) location.assign(account);
}

/** The message of the `errors` area for whatever was thrown. */
export function errorMessage(error: unknown): string {
  return errors()[error instanceof ApiError ? error.code : 'internal'];
}
