/** Numbers, dates and addresses as the panel writes them. `tag` is the `Intl` locale. */

export function megabytes(bytes: number, tag: string): string {
  const value = bytes / (1024 * 1024);
  return `${value.toLocaleString(tag, { maximumFractionDigits: 1 })} MB`;
}

/** "9 dez" or "9 Dec", without the "de" and the dot Portuguese adds. */
export function shortDate(at: number, tag: string): string {
  const parts = new Intl.DateTimeFormat(tag, { day: 'numeric', month: 'short' }).formatToParts(at);
  const part = (type: string) => parts.find((found) => found.type === type)?.value ?? '';
  return `${part('day')} ${part('month').replace(/\.$/, '')}`;
}

/** Six digits in two groups, easier to read across a room. */
export function spacedPin(pin: string): string {
  return pin.replace(/^(\d{3})(\d{3})$/, '$1 $2');
}

export const withoutScheme = (url: string) => url.replace(/^https?:\/\//, '');
