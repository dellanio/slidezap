import { LIMITS } from './limits.js';

const SPACE_OR_CONTROL = /[\s\p{Cc}]/u;
const WEB_PREFIX = /^https?:\/\//i;

/** Returns the normalized form of an `http(s)` link, or null when it must not be shown. */
export function parseLinkUrl(raw: string): string | null {
  if (raw.length > LIMITS.linkUrl || SPACE_OR_CONTROL.test(raw) || !WEB_PREFIX.test(raw)) {
    return null;
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.username !== '' || url.password !== '') return null;
  // Percent-encoding can make the normalized form longer than the input.
  return url.href.length <= LIMITS.linkUrl ? url.href : null;
}

/** Host shown next to a link label. Internationalized names stay in punycode on purpose. */
export function linkDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\.(?=.+\.)/, '');
  } catch {
    return '';
  }
}
