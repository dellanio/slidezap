/** An address as the audience would type it: without the scheme and the closing slash. */
export function displayUrl(url: string): string {
  return url.replace(/^https?:\/\//i, '').replace(/\/$/, '');
}

export function dayAndMonth(at: number, locale: string, timeZone?: string): string {
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', timeZone }).format(at);
}

export function imageUrl(deckId: string, hash: string): string {
  return `/img/${encodeURIComponent(deckId)}/${encodeURIComponent(hash)}`;
}
