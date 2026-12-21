const BASE = 'http://internal.invalid';

/** `?next=` after signing in: only a path of this site, never another address. */
export function safeNext(raw: string | null, fallback = '/app'): string {
  if (!raw?.startsWith('/') || raw.startsWith('//') || /[\\\p{Cc}]/u.test(raw)) return fallback;
  const url = new URL(raw, BASE);
  if (url.origin !== BASE || url.pathname.startsWith('//')) return fallback;
  // Coming back to the sign-in page would loop.
  if (url.pathname === '/entrar') return fallback;
  return url.pathname + url.search + url.hash;
}
