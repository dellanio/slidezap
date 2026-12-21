import type { PairKind } from '@slidezap/protocol';

const MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

export function cookieName(kind: PairKind): string {
  return `sz_${kind}`;
}

/** WebKit refuses `Secure` cookies over plain HTTP, which only happens on localhost. */
function isLocalHttp(appOrigin: string): boolean {
  const { protocol, hostname } = new URL(appOrigin);
  return protocol === 'http:' && hostname === 'localhost';
}

/** The room token of a screen or remote, sent back only on its own WebSocket route. */
export function roomCookie(kind: PairKind, code: string, token: string, appOrigin: string): string {
  const attributes = [
    `${cookieName(kind)}=${token}`,
    `Path=/ws/${code}/${kind}`,
    `Max-Age=${MAX_AGE_SECONDS}`,
    'HttpOnly',
    'SameSite=Strict',
  ];
  if (!isLocalHttp(appOrigin)) attributes.push('Secure');
  return attributes.join('; ');
}

export function readCookie(request: Request, name: string): string | null {
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const at = part.indexOf('=');
    if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
  }
  return null;
}
