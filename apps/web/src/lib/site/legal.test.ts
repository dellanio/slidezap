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

/** What the site was built with. */
const built = {
  origin: 'https://slides.example',
  server: { 'pt-BR': '', en: '' },
  proxied: false,
};

describe('legal texts', () => {
  it('says the same things, section by section, in both languages', () => {
    expect(shape(en)).toEqual(shape(ptBR));
    for (const server of ['', 'Example']) {
      for (const proxied of [false, true]) {
        const places = { server, proxied };
        expect(shape(en.privacy(places))).toEqual(shape(ptBR.privacy(places)));
      }
    }
  });

  it.each([ptBR, en])('names either the server of the site or Cloudflare, never both', (t) => {
    const own = JSON.stringify(t.privacy({ server: 'Example Cloud', proxied: false }));
    expect(own.match(/Example Cloud/g)).toHaveLength(4);
    expect(own).not.toContain('Cloudflare');
    expect(JSON.stringify(t.privacy({ server: '', proxied: false }))).toContain('Cloudflare');
  });

  it.each([ptBR, en])('says when Cloudflare stands in front of the server of the site', (t) => {
    const { sections } = t.privacy({ server: 'Example Cloud', proxied: true });
    const own = JSON.stringify(sections);
    expect(own.match(/Example Cloud/g)).toHaveLength(4);
    expect(own).toMatch(/A rede da Cloudflare fica entre|Cloudflare’s network stands between/);
    expect(own).toMatch(/viram, e da rede da Cloudflare,|saw them, and of Cloudflare’s network,/);
    // Nothing is stored there on purpose.
    expect(own).not.toMatch(/Na Cloudflare|At Cloudflare/);
  });

  it.each([ptBR, en])('has nothing to add about it when the site runs at Cloudflare', (t) => {
    expect(t.privacy({ server: '', proxied: true })).toEqual(
      t.privacy({ server: '', proxied: false }),
    );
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
      props: { document, contact: 'contato@example.com', ...built },
    });
    expect(body).toContain('href="mailto:contato@example.com"');
    expect(body).not.toContain(ptBR.contactMissing);
  });

  it.each(['privacy', 'terms'] as const)('%s: invents no address when none is set', (document) => {
    const { body } = render(LegalPage, { props: { document, contact: '', ...built } });
    expect(body).toContain(ptBR.contactMissing);
    expect(body).not.toContain('mailto:');
    expect(body).not.toContain('@');
  });
});
