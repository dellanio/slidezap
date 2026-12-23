import { LIMITS } from '@slidezap/protocol';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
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
