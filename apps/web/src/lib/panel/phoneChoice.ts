/** What joins the reading of a PDF to the choices of the presenter for the phones. */
import type { DeckPhone } from '@slidezap/protocol';

type Reading = Pick<DeckPhone, 'own' | 'slides'>;

/**
 * A new reading under the choices already made. Slides kept as pictures stay so only when they
 * are the slides of the same file.
 */
export function withReading(
  current: DeckPhone | null,
  { own, slides }: Reading,
  { sameFile }: { sameFile: boolean },
): DeckPhone {
  return {
    layout: current?.layout ?? null,
    palette: current?.palette ?? 'slides',
    pictures: (sameFile && current?.pictures) || [],
    own,
    slides,
  };
}

const plain = (title: string) => title.trim().toLowerCase();

/** Whether the titles read now are those of the presentation: a wrong file is easy to pick. */
export function sameTalk(
  read: readonly { n: number; title: string }[],
  stored: readonly { n: number; title: string }[],
): boolean {
  if (read.length !== stored.length) return false;
  const titles = new Map(stored.map(({ n, title }) => [n, plain(title)]));
  const equal = read.filter(({ n, title }) => titles.get(n) === plain(title)).length;
  return equal >= read.length * 0.6;
}
