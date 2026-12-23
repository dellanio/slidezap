import { pickLocale, type Locale } from './detect.ts';

const STORAGE_KEY = 'slidezap.locale';

let current = $state<Locale>('pt-BR');

export const locale = {
  get current(): Locale {
    return current;
  },
};

function apply(next: Locale): void {
  current = next;
  // There is none while the site is built: `hooks.server.ts` writes the language there.
  if (typeof document !== 'undefined') document.documentElement.lang = next;
}

/**
 * A page with one address per language is in the language of its address (`site/addresses.ts`).
 * Elsewhere, and in the browser only, the reader decides.
 */
export function initLocale(address: Locale | null = null): void {
  if (address) return apply(address);
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(STORAGE_KEY);
  } catch {
    // Storage can be blocked; the browser language still applies.
  }
  apply(pickLocale(stored, navigator.languages));
}

export function setLocale(next: Locale): void {
  apply(next);
  rememberLocale(next);
}

/** The choice alone, for a link that leads to the page in that language. */
export function rememberLocale(next: Locale): void {
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Without storage the choice lasts until the page is closed.
  }
}

export interface Area<T> {
  (): T;
  /** Downloads English before it is needed. */
  load: () => Promise<void>;
}

/**
 * Messages of one area. Portuguese ships with the page; English is downloaded the first time it
 * is needed, and Portuguese shows until it arrives.
 */
export function defineMessages<T>(ptBR: T, loadEn: () => Promise<{ default: T }>): Area<T> {
  let en = $state.raw<T | undefined>(undefined);
  let loading: Promise<void> | undefined;
  const load = () =>
    (loading ??= loadEn().then(
      (module) => {
        en = module.default;
      },
      () => {
        loading = undefined;
      },
    ));
  const read = () => {
    if (current !== 'en') return ptBR;
    if (en !== undefined) return en;
    void load();
    return ptBR;
  };
  return Object.assign(read, { load });
}
