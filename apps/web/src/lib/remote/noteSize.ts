/** The size of the letter of the notes, in px: chosen once and kept on the phone. */
export const NOTE_SIZES = [16, 19, 22, 26, 30] as const;
export type NoteSize = (typeof NOTE_SIZES)[number];

const DEFAULT: NoteSize = 19;
const KEY = 'slidezap.notes.size';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** `store` is a function because reading `localStorage` itself can throw. */
export function loadNoteSize(store: () => Store = () => localStorage): NoteSize {
  try {
    const kept = Number(store().getItem(KEY));
    return NOTE_SIZES.find((size) => size === kept) ?? DEFAULT;
  } catch {
    return DEFAULT;
  }
}

export function saveNoteSize(size: NoteSize, store: () => Store = () => localStorage): void {
  try {
    store().setItem(KEY, String(size));
  } catch {
    // Blocked storage: the choice lasts until the page is closed.
  }
}

/** One step smaller or larger, stopping at the ends. */
export function stepNoteSize(size: NoteSize, by: -1 | 1): NoteSize {
  return NOTE_SIZES[NOTE_SIZES.indexOf(size) + by] ?? size;
}
