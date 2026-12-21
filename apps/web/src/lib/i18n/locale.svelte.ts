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
  document.documentElement.lang = next;
}

/** Runs in the browser only, after the first render: prerendered pages are Portuguese. */
export function initLocale(): void {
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
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Without storage the choice lasts until the page is closed.
  }
}

/**
 * Messages of one area. Portuguese ships with the page; English is downloaded the first time it
 * is needed, and Portuguese shows until it arrives.
 */
export function defineMessages<T>(ptBR: T, loadEn: () => Promise<{ default: T }>): () => T {
  let en = $state.raw<T | undefined>(undefined);
  let loading: Promise<void> | undefined;
  return () => {
    if (current !== 'en') return ptBR;
    if (en !== undefined) return en;
    loading ??= loadEn().then(
      (module) => {
        en = module.default;
      },
      () => {
        loading = undefined;
      },
    );
    return ptBR;
  };
}
