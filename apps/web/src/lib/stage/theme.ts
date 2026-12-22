/*
 * The theme of the big screen. It comes with the presentation; `T` changes it on this computer,
 * for this room, until the tab closes. The last one shown also dresses the page where the PIN is
 * typed. Without storage the screen only forgets the choice.
 */
import { THEMES, type Theme } from '@slidezap/protocol';

const CHOSEN = 'slidezap-screen-theme:';
const LAST = 'slidezap-screen-theme';

function read(store: () => Storage, key: string): Theme | null {
  try {
    const value = store().getItem(key);
    return THEMES.find((theme) => theme === value) ?? null;
  } catch {
    return null;
  }
}

function write(store: () => Storage, key: string, theme: Theme): void {
  try {
    store().setItem(key, theme);
  } catch {
    // Storage blocked or full.
  }
}

export const otherTheme = (theme: Theme | undefined): Theme =>
  theme === 'escura' ? 'ultravioleta' : 'escura';

export const chosenTheme = (code: string): Theme | null =>
  read(() => sessionStorage, CHOSEN + code);

export const chooseTheme = (code: string, theme: Theme): void =>
  write(() => sessionStorage, CHOSEN + code, theme);

export const rememberTheme = (theme: Theme): void => write(() => localStorage, LAST, theme);

export const lastTheme = (): Theme => read(() => localStorage, LAST) ?? 'ultravioleta';
