/**
 * The pairing secret arrives after `#`, which the browser never sends to a server. It is read
 * once and erased from the address, so that it does not stay in the history.
 */
export function takeSecret(
  location: Pick<Location, 'pathname' | 'search' | 'hash'>,
  history: Pick<History, 'state' | 'replaceState'>,
): string | null {
  const secret = location.hash.slice(1);
  if (!location.hash) return null;
  history.replaceState(history.state, '', location.pathname + location.search);
  return secret || null;
}
