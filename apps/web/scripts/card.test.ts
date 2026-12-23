import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import en from '../src/lib/i18n/card/en.ts';
import ptBR from '../src/lib/i18n/card/pt-BR.ts';
import { withCard } from './card.ts';

const page = readFileSync(new URL('../src/audience/audience.html', import.meta.url), 'utf8');
const html = withCard(page, 'https://slides.example');
const head = html.slice(0, html.indexOf('</head>'));

/** The tag of a property, as it is written in the page. */
const tag = (name: string) =>
  [...head.matchAll(/<meta [^>]*>/g)]
    .map(([text]) => text)
    .find((text) => text.includes(`"${name}"`));

describe('the card of a room link', () => {
  it('is in the head of the audience page, in Portuguese, with the English beside it', () => {
    expect(tag('og:title')).toBe(
      `<meta property="og:title" content="${ptBR.title}" data-en="${en.title}" />`,
    );
    expect(tag('og:description')).toBe(
      `<meta property="og:description" content="${ptBR.description}" data-en="${en.description}" />`,
    );
    expect(tag('og:locale')).toBe('<meta property="og:locale" content="pt_BR" data-en="en_US" />');
  });

  it('shows the image of the site, by its full address', () => {
    expect(tag('og:image')).toBe(
      '<meta property="og:image" content="https://slides.example/og.png" />',
    );
    expect(tag('twitter:card')).toContain('summary_large_image');
  });

  it('names no address, which only an open room has', () => {
    expect(tag('og:url')).toBeUndefined();
  });

  it('has a description that fits the two lines an app shows', () => {
    for (const { description } of [ptBR, en]) expect(description.length).toBeLessThanOrEqual(80);
  });

  it('keeps the rest of the page as it was', () => {
    const cards = /\n? *<meta (property="og:|name="twitter:)[^>]*>/g;
    expect(html.replace(cards, '').replace(/\s+/g, '')).toBe(page.replace(/\s+/g, ''));
  });

  it('refuses a page with nowhere to put it', () => {
    expect(() => withCard('<p></p>', 'https://slides.example')).toThrow('head');
  });
});
