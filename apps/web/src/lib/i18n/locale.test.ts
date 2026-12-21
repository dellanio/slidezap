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

  it('remembers a manual choice', async () => {
    const setItem = vi.fn();
    const { setLocale, element } = await load({ setItem });
    setLocale('en');
    expect(setItem).toHaveBeenCalledWith('slidezap.locale', 'en');
    expect(element.lang).toBe('en');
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
});
