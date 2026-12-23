import { describe, expect, it } from 'vitest';
import { languageOf, PAGES, translationsOf } from './addresses.ts';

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
    expect(['/', '/privacidade', '/termos'].map(languageOf)).toEqual(Array(3).fill('pt-BR'));
    expect(['/en', '/en/privacy', '/en/terms'].map(languageOf)).toEqual(Array(3).fill('en'));
    for (const path of ['/entrar', '/app', '/denunciar', '/j/K7QM', '/en/nothing', '/english']) {
      expect(languageOf(path), path).toBeNull();
    }
  });

  it('finds the same page in the other language', () => {
    expect(translationsOf('/termos')).toEqual({ 'pt-BR': '/termos', en: '/en/terms' });
    expect(translationsOf('/en')).toEqual({ 'pt-BR': '/', en: '/en' });
    expect(translationsOf('/entrar')).toBeNull();
  });
});
