import type { Locale } from '../i18n/detect.ts';

/**
 * The language of a public page, or null where the reader chooses. The name of the route tells it:
 * this runs on every screen, and a list of addresses would weigh on all.
 */
export function languageOf(route: string | null): Locale | null {
  if (route?.startsWith('/(site)/(portuguese)')) return 'pt-BR';
  return route && /^\/\(site\)\/en(\/|$)/.test(route) ? 'en' : null;
}
