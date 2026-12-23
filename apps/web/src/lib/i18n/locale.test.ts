import { afterEach, describe, expect, it, vi } from 'vitest';

async function load(storage: Partial<Storage>, languages: string[] = ['pt-BR']) {
  vi.resetModules();
  const element = { lang: 'pt-BR' };
  vi.stubGlobal('document', { documentElement: element });
  vi.stubGlobal('navigator', { languages });
  vi.stubGlobal('localStorage', storage);
  return { ...(await import('./locale.svelte.ts')), element };
}

afterEach(() => vi.unstubAllGlobals());

describe('locale', () => {
  it('takes the browser language and sets the language of the document', async () => {
    const { initLocale, locale, element } = await load({ getItem: () => null }, ['en-US']);
    initLocale();
    expect(locale.current).toBe('en');
    expect(element.lang).toBe('en');
  });

  it('takes the language of the address over the browser and over a choice made before', async () => {
    const { initLocale, locale, element } = await load({ getItem: () => 'en' }, ['en-US']);
    initLocale('pt-BR');
    expect(locale.current).toBe('pt-BR');
    expect(element.lang).toBe('pt-BR');
    // Back on a page with a single address, the choice counts again.
    initLocale();
    expect(locale.current).toBe('en');
  });

  it('remembers a manual choice', async () => {
    const setItem = vi.fn();
    const { setLocale, element } = await load({ setItem });
    setLocale('en');
    expect(setItem).toHaveBeenCalledWith('slidezap.locale', 'en');
    expect(element.lang).toBe('en');
  });

  it('remembers the language of a link without changing the page being left', async () => {
    const setItem = vi.fn();
    const { rememberLocale, locale } = await load({ setItem });
    rememberLocale('en');
    expect(setItem).toHaveBeenCalledWith('slidezap.locale', 'en');
    expect(locale.current).toBe('pt-BR');
  });

  it('works when storage is blocked', async () => {
    const blocked = () => {
      throw new Error('blocked');
    };
    const { initLocale, setLocale, locale } = await load({ getItem: blocked, setItem: blocked });
    initLocale();
    expect(locale.current).toBe('pt-BR');
    setLocale('en');
    expect(locale.current).toBe('en');
  });

  it('downloads English only when it is used', async () => {
    const { defineMessages, setLocale } = await load({ setItem: () => {} });
    const loadEn = vi.fn(async () => ({ default: { hello: 'Hello' } }));
    const messages = defineMessages({ hello: 'Olá' }, loadEn);
    expect(messages().hello).toBe('Olá');
    expect(loadEn).not.toHaveBeenCalled();
    setLocale('en');
    expect(messages().hello).toBe('Olá');
    await vi.waitFor(() => expect(messages().hello).toBe('Hello'));
    expect(loadEn).toHaveBeenCalledOnce();
  });

  it('has English ready for the first drawing when it is loaded before', async () => {
    const { defineMessages, initLocale } = await load({});
    const { loadEnglish } = await import('./english.ts');
    const loadEn = vi.fn(async () => ({ default: { hello: 'Hello' } }));
    const messages = defineMessages({ hello: 'Olá' }, loadEn);
    await loadEnglish(messages);
    expect(messages().hello).toBe('Olá');
    initLocale('en');
    expect(messages().hello).toBe('Hello');
    expect(loadEn).toHaveBeenCalledOnce();
  });
});
