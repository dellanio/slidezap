import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PAGES, translationsOf } from './addresses.ts';
import { languageOf } from './language.ts';

describe('addresses of the public pages', () => {
  it('has one address per language, never shared', () => {
    const all = Object.values(PAGES).flatMap((page) => Object.values(page));
    expect(new Set(all).size).toBe(6);
    expect(Object.values(PAGES).map((page) => page.en)).toEqual([
      '/en',
      '/en/privacy',
      '/en/terms',
    ]);
  });

  it('tells the language of those pages, and of no other', () => {
    const groups = { 'pt-BR': '/(site)/(portuguese)', en: '/(site)' } as const;
    for (const page of Object.values(PAGES)) {
      for (const language of ['pt-BR', 'en'] as const) {
        const route = `${groups[language]}${page[language]}`.replace(/\/$/, '');
        expect(existsSync(`src/routes${route}/+page.svelte`), route).toBe(true);
        expect(languageOf(route), route).toBe(language);
      }
    }
    for (const route of ['/entrar', '/app', '/(site)/denunciar', '/screen/[code]', '/(site)/end']) {
      expect(languageOf(route), route).toBeNull();
    }
    // An address that no route answers.
    expect(languageOf(null)).toBeNull();
  });

  it('finds the same page in the other language', () => {
    expect(translationsOf('/termos')).toEqual({ 'pt-BR': '/termos', en: '/en/terms' });
    expect(translationsOf('/en')).toEqual({ 'pt-BR': '/', en: '/en' });
    expect(translationsOf('/entrar')).toBeNull();
  });
});
