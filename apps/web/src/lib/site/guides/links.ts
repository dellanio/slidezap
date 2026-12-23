/** How the other pages call each guide. Kept apart, so that linking to one does not load it. */
import { GUIDES, type GuideName } from './addresses.ts';

export const GUIDES_TITLE = 'Guias para a sua apresentação';

const words: Record<GuideName, { name: string; teaser: string }> = {
  presentPdf: {
    name: 'Como apresentar um PDF',
    teaser: 'Em tela cheia no projetor e no celular de cada pessoa.',
  },
  interactiveSlides: {
    name: 'Slides interativos',
    teaser: 'O que são, cinco ideias para usar e como montar os seus.',
  },
  livePoll: {
    name: 'Enquete ao vivo',
    teaser: 'A plateia vota pelo celular e o placar sai no telão.',
  },
  mentimeter: {
    name: 'Alternativa ao Mentimeter',
    teaser: 'O que cada um faz, com as fontes e a data.',
  },
  phoneSlides: {
    name: 'Como fazer slides pelo celular',
    teaser: 'Do aplicativo ao PDF, e do PDF à plateia, sem notebook.',
  },
};

export interface GuideLink {
  page: GuideName;
  path: string;
  name: string;
  teaser: string;
}

export const GUIDE_LINKS: readonly GuideLink[] = (Object.keys(GUIDES) as GuideName[]).map(
  (page) => ({ page, path: GUIDES[page], ...words[page] }),
);
