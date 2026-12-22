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
const nowhere = { 'pt-BR': '', en: '' };
const built = { origin: 'https://slides.example', server: nowhere, images: nowhere };

describe('legal texts', () => {
  it('says the same things, section by section, in both languages', () => {
    expect(shape(en)).toEqual(shape(ptBR));
    for (const server of ['', 'Example']) {
      for (const images of ['', 'Example Bucket']) {
        const places = { server, images };
        expect(shape(en.privacy(places))).toEqual(shape(ptBR.privacy(places)));
      }
    }
  });

  it.each([ptBR, en])('names either the server of the site or Cloudflare, never both', (t) => {
    const own = JSON.stringify(t.privacy({ server: 'Example Cloud', images: '' }));
    expect(own.match(/Example Cloud/g)).toHaveLength(4);
    expect(own).not.toContain('Cloudflare');
    expect(JSON.stringify(t.privacy({ server: '', images: '' }))).toContain('Cloudflare');
  });

  it.each([ptBR, en])('names the bucket for the images, and the server only for the rest', (t) => {
    const text = (images: string) => JSON.stringify(t.privacy({ server: 'Example Cloud', images }));
    const own = text('Example Bucket');
    expect(own.match(/Example Bucket/g)).toHaveLength(2);
    expect(own.match(/Example Cloud/g)).toHaveLength(3);
    expect(own).not.toMatch(/sala ao vivo e imagens|live room and images/);
    expect(text('')).toMatch(/sala ao vivo e imagens|live room and images/);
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
