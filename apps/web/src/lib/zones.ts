/**
 * Each zone is served with its own content security policy (see `scripts/headers.ts`), so
 * moving between zones has to load a new document.
 */
export type Zone = 'site' | 'account' | 'live';

export function zoneOf(pathname: string): Zone {
  const first = pathname.split('/')[1];
  if (first === 'entrar' || first === 'app') return 'account';
  if (first === 'j' || first === 'screen' || first === 'remote') return 'live';
  return 'site';
}
