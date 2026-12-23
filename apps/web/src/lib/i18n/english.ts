import type { Area } from './locale.svelte.ts';

/** For a page whose address is in English: its first drawing, in the build too, needs the words. */
export async function loadEnglish(...areas: Pick<Area<unknown>, 'load'>[]): Promise<void> {
  await Promise.all(areas.map((area) => area.load()));
}
