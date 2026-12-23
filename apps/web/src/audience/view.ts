/** What the audience page decides, kept apart from how it draws it. */
import { parseCode, type PublicLink, type PublicSlide, type PublicState } from '@slidezap/protocol';
import type { Phase, PushedImages } from '#lib/rt/types.ts';

/** The room code of a `/j/:code` address, or null when it cannot name a room. */
export function codeFromPath(pathname: string): string | null {
  const parsed = parseCode(pathname.split('/')[2] ?? '');
  return parsed.ok ? parsed.code : null;
}

export type Screen =
  'loading' | 'live' | 'poll' | 'links' | 'full' | 'notFound' | 'gone' | 'crowded' | 'refused';

export function screenFor(phase: Phase, room: PublicState | null): Screen {
  if (phase === 'notFound' || phase === 'gone' || phase === 'full') return phase;
  if (phase === 'unauthorized' || phase === 'replaced') return 'refused';
  if (!room) return phase === 'crowded' ? 'crowded' : 'loading';
  if (phase === 'ended' || room.status === 'ended') return 'links';
  return room.poll?.open ? 'poll' : 'live';
}

/** The slide on the phone: the presenter's, or the one the person went back to. */
export function viewedSlide(room: PublicState, chosen: number | null): PublicSlide | undefined {
  const number = Math.min(chosen ?? room.slide, room.maxSlideReached);
  return room.slides.find((slide) => slide.n === number);
}

/**
 * The choice after stepping back or forth inside what was already shown. Null follows the
 * presenter again.
 */
export function step(room: PublicState, chosen: number | null, by: -1 | 1): number | null {
  const from = chosen ?? room.slide;
  const to = Math.min(Math.max(from + by, 1), room.maxSlideReached);
  return to === room.slide ? null : to;
}

/**
 * Null while the image is withheld, and for the moment in which it is expected over the socket;
 * otherwise what came over the socket or, failing that, its HTTP address.
 */
export function slideImage(
  room: PublicState,
  slide: PublicSlide,
  pushed?: PushedImages | null,
): string | null {
  const hash = slide.h1280;
  if (hash === null) return null;
  return (
    pushed?.urls.get(hash) ?? (pushed?.awaited === hash ? null : `/img/${room.deckId}/${hash}`)
  );
}

/** The slides that go into the file: none without permission, nor one whose image was kept back. */
export function slidesToTake(room: PublicState): PublicSlide[] {
  return room.download ? room.slides.filter((slide) => slide.h1920 !== null) : [];
}

/** Only web addresses become links; the server already refuses the others. */
export function safeLinks(links: readonly PublicLink[]): PublicLink[] {
  return links.filter((link) => /^https?:\/\//i.test(link.url));
}

export function linksAsText(links: readonly PublicLink[]): string {
  return links.map((link) => `${link.label}\n${link.url}`).join('\n\n');
}

/** Day and short month, as in "28 dez": `Intl` alone writes "28 de dez." in Portuguese. */
export function dayAndMonth(time: number, locale: string): { day: string; month: string } {
  const parts = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).formatToParts(
    time,
  );
  const part = (type: 'day' | 'month') => parts.find((p) => p.type === type)?.value ?? '';
  return { day: part('day'), month: part('month').replace('.', '') };
}

export interface LinkGroup {
  slide: number;
  title: string;
  links: PublicLink[];
}

/** The links of the slide on the phone, and those of the other slides, slide by slide. */
export function groupLinks(
  room: PublicState,
  current: number | null,
): { here: PublicLink[]; others: LinkGroup[] } {
  const groups = new Map<number, LinkGroup>();
  const here: PublicLink[] = [];
  for (const link of safeLinks(room.links)) {
    if (link.slide === current) {
      here.push(link);
      continue;
    }
    let group = groups.get(link.slide);
    if (!group) {
      const title = room.slides.find((slide) => slide.n === link.slide)?.title ?? '';
      group = { slide: link.slide, title, links: [] };
      groups.set(link.slide, group);
    }
    group.links.push(link);
  }
  return { here, others: [...groups.values()].sort((a, b) => a.slide - b.slide) };
}

/** What happened in the room since the picture was enlarged and deserves a word over it. */
export function zoomNews(
  room: PublicState,
  zoom: { slide: number; live: number; poll: number | null },
): 'poll' | 'slide' | null {
  if (room.poll?.open && room.poll.id !== zoom.poll) return 'poll';
  return room.slide !== zoom.live && room.slide !== zoom.slide ? 'slide' : null;
}
