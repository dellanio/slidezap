/* Addresses of throwaway e-mail services, which take one minute to make and belong to nobody. */
import { DISPOSABLE_DOMAINS } from './disposableDomains.js';

let known: Set<string> | null = null;

export function isDisposable(email: string): boolean {
  known ??= new Set(DISPOSABLE_DOMAINS.split('\n'));
  const domain = email.slice(email.lastIndexOf('@') + 1).toLowerCase();
  const labels = domain.split('.').filter(Boolean);
  // `inbox.example.com` is of who has `example.com`.
  return labels.some((_, i) => known!.has(labels.slice(i).join('.')));
}
