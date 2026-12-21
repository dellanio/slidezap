import type { Patch, PublicState } from './types.js';

/** Deep equality for JSON-shaped values. */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every(
      (key) =>
        Object.hasOwn(b, key) &&
        same((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]),
    )
  );
}

/** The items added at the end, or null when `next` does not merely extend `prev`. */
function appended<T>(prev: T[], next: T[]): T[] | null {
  const extendsPrev = next.length > prev.length && prev.every((item, i) => same(item, next[i]));
  return extendsPrev ? next.slice(prev.length) : null;
}

/** Null means there is nothing to send. Both views must belong to the same role. */
export function diffView<V extends PublicState>(prev: V, next: V): Patch<V> | null {
  const changed: Partial<V> = {};
  const lists: Pick<Patch, 'slidesAppend' | 'linksAppend'> = {};

  for (const key of Object.keys(next) as (keyof V)[]) {
    if (same(prev[key], next[key])) continue;
    if (key === 'slides') {
      const added = appended(prev.slides, next.slides);
      if (added) {
        lists.slidesAppend = added;
        continue;
      }
    }
    if (key === 'links') {
      const added = appended(prev.links, next.links);
      if (added) {
        lists.linksAppend = added;
        continue;
      }
    }
    changed[key] = next[key];
  }

  const patch = { ...changed, ...lists };
  return Object.keys(patch).length > 0 ? patch : null;
}

export function applyPatch<V extends PublicState>(view: V, patch: Patch<V>): V {
  const { slidesAppend, linksAppend, ...replaced } = patch;
  const next: V = { ...view, ...replaced };
  if (slidesAppend) next.slides = [...next.slides, ...slidesAppend];
  if (linksAppend) next.links = [...next.links, ...linksAppend];
  return next;
}
