/**
 * Each layout is a stylesheet with fonts of its own, fetched only by the rooms that use it. The
 * component comes along, so that a room without a phone layout downloads none of this.
 */
import type { PhoneLayout } from '@slidezap/protocol';
import type PhoneSlide from './PhoneSlide.svelte';

const STYLES: Record<PhoneLayout, () => Promise<unknown>> = {
  poster: () => import('./layouts/poster.css'),
  magazine: () => import('./layouts/magazine.css'),
  cinema: () => import('./layouts/cinema.css'),
  tiles: () => import('./layouts/tiles.css'),
  focus: () => import('./layouts/focus.css'),
};

export async function loadLayout(layout: PhoneLayout): Promise<typeof PhoneSlide> {
  const [drawing] = await Promise.all([import('./PhoneSlide.svelte'), STYLES[layout]()]);
  return drawing.default;
}
