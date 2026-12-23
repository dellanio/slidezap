/** The words of every slide, ready to be laid out on a phone. Rules only: nothing leaves here. */
import { PHONE_LIMITS } from '@slidezap/protocol';
import type { PhoneReading } from '../types.js';
import { classify } from './classify.js';
import { colorsFromPages } from './colors.js';
import { withoutFurniture } from './furniture.js';
import type { PageParts } from './page.js';

export function readingOf(pages: PageParts[]): PhoneReading {
  const slides: PhoneReading['slides'] = [];
  let bytes = 0;
  for (const page of withoutFurniture(pages)) {
    const content = classify(page);
    if (!content) continue;
    bytes += JSON.stringify({ n: page.n, content }).length + 1;
    // A talk with this much text goes on as pictures.
    if (bytes > PHONE_LIMITS.bytes - 2) break;
    slides.push({ n: page.n, content });
  }
  return { own: colorsFromPages(pages), slides };
}
