import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PAGES } from '../addresses.ts';
import { languageOf } from '../language.ts';
import { guideData } from '../structured.ts';
import { GUIDES, languageLinksOf } from './addresses.ts';
import { glued, headTitle, pathOf, pieces, type Block, type Guide, type Picture } from './guide.ts';
import { ALL_GUIDES } from './index.ts';
import { GUIDE_LINKS } from './links.ts';

const blocksOf = (guide: Guide) => guide.sections.flatMap(({ blocks }) => blocks);

function textsOf(block: Block): string[] {
  if (typeof block === 'string') return [block];
  if ('list' in block) return block.list;
  if ('steps' in block) return block.steps;
  if ('table' in block) return block.table.rows.flat();
  return [];
}

const linksOf = (guide: Guide) =>
  blocksOf(guide)
    .flatMap(textsOf)
    .flatMap(pieces)
    .flatMap(({ href }) => href ?? []);

/** Width and height written in the file, in the two forms of WebP that a picture here can have. */
function sizeOf(file: string): [number, number] {
  const bytes = readFileSync(file);
  expect(bytes.toString('latin1', 8, 16)).toBe('WEBPVP8 ');
  return [bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff];
}

describe('guides', () => {
  it('has one page for each address, linked by its own words', () => {
    expect(ALL_GUIDES.map(pathOf).sort()).toEqual(Object.values(GUIDES).sort());
    expect(GUIDE_LINKS.map(({ path }) => path)).toEqual(Object.values(GUIDES));
    for (const words of [ALL_GUIDES.map(headTitle), ALL_GUIDES.map((guide) => guide.heading)]) {
      expect(new Set(words).size).toBe(ALL_GUIDES.length);
    }
  });

  it('is in Portuguese, and its other language is the English home page', () => {
    for (const path of Object.values(GUIDES)) {
      const route = `/(site)/(portuguese)/(guides)${path}`;
      expect(existsSync(`src/routes${route}/+page.svelte`), path).toBe(true);
      expect(languageOf(route), path).toBe('pt-BR');
      expect(languageLinksOf(path), path).toEqual({ 'pt-BR': path, en: PAGES.home.en });
    }
    expect(languageLinksOf('/termos')).toEqual(PAGES.terms);
    expect(languageLinksOf('/denunciar')).toBeNull();
  });

  it.each(ALL_GUIDES.map((guide) => [guide.name, guide] as const))(
    '%s: fits a search result, and all it points to exists',
    (_, guide) => {
      expect(headTitle(guide).length).toBeLessThanOrEqual(60);
      expect(guide.description.length).toBeLessThanOrEqual(155);
      expect(guide.updated >= guide.published).toBe(true);
      const titles = guide.sections.map(({ title }) => title);
      expect(new Set(titles).size).toBe(titles.length);

      const known: string[] = Object.values(GUIDES).filter((path) => path !== pathOf(guide));
      const [own, outside] = [true, false].map((inside) =>
        linksOf(guide).filter((href) => href.startsWith('/') === inside),
      );
      expect(own?.length).toBeGreaterThan(0);
      for (const href of own ?? []) expect(known).toContain(href);
      for (const href of outside ?? []) expect(href).toMatch(/^https:\/\//);

      for (const block of blocksOf(guide)) {
        if (typeof block !== 'string' && 'table' in block) {
          for (const row of block.table.rows) {
            expect(row).toHaveLength(block.table.columns.length + 1);
          }
        }
      }
    },
  );

  it('shows pictures that exist, in their real size', () => {
    const pictures = ALL_GUIDES.flatMap(blocksOf).filter(
      (block): block is Picture => typeof block !== 'string' && 'file' in block,
    );
    expect(pictures.length).toBeGreaterThan(0);
    for (const { file, width, height, alt } of pictures) {
      const path = `static/images/${file}`;
      expect(existsSync(path), file).toBe(true);
      expect(sizeOf(path), file).toEqual([width, height]);
      expect(alt, file).toMatch(/\.$/);
    }
  });

  it('says from which page and day the facts about another product come', () => {
    const guide = ALL_GUIDES.find(({ name }) => name === 'mentimeter');
    const text = blocksOf(guide!).flatMap(textsOf).join('\n');
    expect(text).toContain('consultadas em 23 de dezembro de 2026');
    expect(text).toContain('não tem ligação com o Mentimeter');
    const sources = linksOf(guide!).filter((href) => href.startsWith('https:'));
    expect(sources).toHaveLength(3);
    for (const href of sources) expect(new URL(href).hostname).toMatch(/\bmentimeter\.com$/);
  });

  it('never leaves a word of one letter at the end of a line of a heading', () => {
    expect(glued('Slides: o que são e como fazer')).toBe(
      'Slides: o\u00a0que são e\u00a0como fazer',
    );
    expect(glued('E a sala')).toBe('E\u00a0a\u00a0sala');
  });

  it('cuts a text at its links', () => {
    expect(pieces('Veja [isto](/a) e [aquilo](https://b.example/c?d=1).')).toEqual([
      { text: 'Veja ' },
      { text: 'isto', href: '/a' },
      { text: ' e ' },
      { text: 'aquilo', href: 'https://b.example/c?d=1' },
      { text: '.' },
    ]);
    expect(pieces('Sem link (nem [este]).')).toEqual([{ text: 'Sem link (nem [este]).' }]);
  });
});

describe('structured data of a guide', () => {
  it.each(ALL_GUIDES.map((guide) => [guide.name, guide] as const))('%s', (_, guide) => {
    const origin = 'https://slides.example';
    const address = `${origin}${pathOf(guide)}`;
    const { '@graph': graph } = guideData(origin, guide) as {
      '@graph': Record<string, unknown>[];
    };
    const [article, trail, faq] = graph;
    expect(article).toMatchObject({
      '@type': guide.name === 'phoneSlides' ? 'BlogPosting' : 'Article',
      mainEntityOfPage: address,
      headline: guide.heading,
      inLanguage: 'pt-BR',
    });
    expect(trail).toMatchObject({
      '@type': 'BreadcrumbList',
      itemListElement: [{ item: `${origin}/` }, { item: address }],
    });
    // Only the questions that the page shows.
    expect(faq).toMatchObject({ '@type': 'FAQPage' });
    expect(faq?.['mainEntity']).toEqual(
      guide.questions.map(({ question, answer }) => ({
        '@type': 'Question',
        name: question,
        acceptedAnswer: { '@type': 'Answer', text: answer },
      })),
    );
  });
});
