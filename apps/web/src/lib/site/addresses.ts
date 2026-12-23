/**
 * The pages search engines find, each with one address per language. A single address that changed
 * language with the browser would be read, and listed, in one language only.
 */
import type { Locale } from '../i18n/detect.ts';

export const PAGES = {
  home: { 'pt-BR': '/', en: '/en' },
  privacy: { 'pt-BR': '/privacidade', en: '/en/privacy' },
  terms: { 'pt-BR': '/termos', en: '/en/terms' },
} as const satisfies Record<string, Record<Locale, string>>;

export type PageName = keyof typeof PAGES;
export type Translations = Record<Locale, string>;

/** The addresses of the same page in each language, or null where one address serves them all. */
export function translationsOf(pathname: string): Translations | null {
  return (
    Object.values(PAGES).find((page) => page['pt-BR'] === pathname || page.en === pathname) ?? null
  );
}

/** Address of the Markdown copy of a page. */
export const markdownOf = (path: string): string => (path === '/' ? '/index.md' : `${path}.md`);
