import { LIMITS } from '@slidezap/protocol';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { initLocale } from '../i18n/locale.svelte.ts';
import { legal } from '../i18n/site/legal/index.ts';
import en from '../i18n/site/legal/en.ts';
import ptBR from '../i18n/site/legal/pt-BR.ts';
import LegalPage from './LegalPage.svelte';

const shape = (value: unknown): unknown =>
  typeof value === 'object' && value !== null
    ? Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, shape(inner)]))
    : typeof value;

const origin = 'https://slides.example';

describe('legal texts', () => {
  it('says the same things, section by section, in both languages', () => {
    expect(shape(en)).toEqual(shape(ptBR));
  });

  it.each([ptBR, en])('tells what is kept, not what the site is built with', (t) => {
    const text = JSON.stringify([t.privacy, t.terms]);
    expect(text).not.toMatch(
      /firebase|firestore|cloudflare|oracle|amazon|ashburn|são paulo|sha-?256|hash|criptogr|cryptogr|digest|workerd|docker|\bapi\b|servidor|\bserver|banco de dados|database/i,
    );
  });

  it.each([ptBR, en])('still says that others take part, and that data leaves Brazil', (t) => {
    const text = JSON.stringify(t.privacy);
    expect(text).toMatch(/outras empresas|other companies/);
    expect(text).toMatch(/fora do Brasil, inclusive nos Estados Unidos|outside Brazil, including/);
  });

  it.each([
    ['pt-BR', ptBR],
    ['en', en],
  ])('%s: the terms state the limits the product enforces', (_, messages) => {
    const text = JSON.stringify(messages.terms);
    for (const number of [
      LIMITS.decksPerAccount,
      LIMITS.deckBytes / 2 ** 20,
      LIMITS.slidesPerDeck,
      LIMITS.roomsPerDay,
      LIMITS.audiencePerRoom,
    ]) {
      expect(text).toMatch(new RegExp(`\\b${number}\\b`));
    }
  });

  it('is found by search engines in each language, at an address of its own', async () => {
    const props = { document: 'privacy', contact: '', origin } as const;
    const alternates = [
      '<link rel="alternate" hreflang="pt-BR" href="https://slides.example/privacidade"/>',
      '<link rel="alternate" hreflang="en" href="https://slides.example/en/privacy"/>',
      '<link rel="alternate" hreflang="x-default" href="https://slides.example/privacidade"/>',
    ];
    await legal.load();
    for (const [locale, t, own] of [
      ['pt-BR', ptBR, '/privacidade'],
      ['en', en, '/en/privacy'],
    ] as const) {
      initLocale(locale);
      const { head, body } = render(LegalPage, { props });
      expect(body).toContain(t.privacy.intro);
      expect(head).toContain(`<link rel="canonical" href="https://slides.example${own}"/>`);
      expect(head).toContain(`type="text/markdown" href="${own}.md"`);
      for (const link of alternates) expect(head).toContain(link);
    }
    initLocale('pt-BR');
  });

  it.each(['privacy', 'terms'] as const)('%s: shows the contact it was built with', (document) => {
    const { body } = render(LegalPage, {
      props: { document, contact: 'contato@example.com', origin },
    });
    expect(body).toContain('href="mailto:contato@example.com"');
    expect(body).not.toContain(ptBR.contactMissing);
  });

  it.each(['privacy', 'terms'] as const)('%s: invents no address when none is set', (document) => {
    const { body } = render(LegalPage, { props: { document, contact: '', origin } });
    expect(body).toContain(ptBR.contactMissing);
    expect(body).not.toContain('mailto:');
    expect(body).not.toContain('@');
  });
});
