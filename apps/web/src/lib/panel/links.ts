/** The form of one link. */
import { LIMITS, linkDomain, parseLinkUrl, type DeckLink } from '@slidezap/protocol';

/** `example.org:8080` is a host with a port; `javascript:` is a scheme. */
const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:(?!\d)/i;

/** The address as it will be stored; a bare `example.org/page` gets `https://`. */
export function linkAddress(typed: string): string | null {
  const text = typed.trim();
  if (text === '') return null;
  const full = HAS_SCHEME.test(text) ? text : `https://${text}`;
  const url = parseLinkUrl(full);
  // A single word is a typo, not a site.
  if (url === null || !new URL(url).hostname.includes('.')) return null;
  return url;
}

export interface LinkFields {
  label: string;
  url: string;
  slide: number;
}

/** A new link, or `previous` with the typed fields; null when the address is not valid. */
export function linkFrom(fields: LinkFields, previous: DeckLink | null): DeckLink | null {
  const url = linkAddress(fields.url);
  if (url === null) return null;
  const label = fields.label.trim() || linkDomain(url);
  return {
    id: previous?.id ?? newLinkId(),
    slide: fields.slide,
    label: label.slice(0, LIMITS.linkLabel),
    url,
    active: previous?.active ?? true,
  };
}

/** A random id, for what is added by hand: links, and the questions of a quiz. */
export function newId(prefix: string): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return prefix + Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export const newLinkId = () => newId('m');

/** In slide order, keeping the order of those on the same slide. */
export const bySlide = (links: readonly DeckLink[]) => [...links].sort((a, b) => a.slide - b.slide);
