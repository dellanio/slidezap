/**
 * Where the guides are. They are for whoever searches in Brazil, in Portuguese only, so each has
 * a single address. Kept apart from the other pages, whose addresses every screen loads.
 */
import { PAGES, translationsOf, type Translations } from '../addresses.ts';

export const GUIDES = {
  presentPdf: '/apresentar-pdf',
  interactiveSlides: '/slides-interativos',
  livePoll: '/enquete-ao-vivo',
  mentimeter: '/alternativa-mentimeter',
  phoneSlides: '/blog/como-fazer-slides-para-apresentar-pelo-celular',
} as const satisfies Record<string, string>;

export type GuideName = keyof typeof GUIDES;

/**
 * Where the language links of the footer lead. A guide has no translation: the other language
 * starts at its home page.
 */
export function languageLinksOf(pathname: string): Translations | null {
  if (Object.values<string>(GUIDES).includes(pathname)) {
    return { 'pt-BR': pathname, en: PAGES.home.en };
  }
  return translationsOf(pathname);
}
