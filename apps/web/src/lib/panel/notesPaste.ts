import { LIMITS, type Notes } from '@slidezap/protocol';

export interface PastedNotes {
  notes: Notes;
  /** Some text pointed at a slide the presentation does not have. */
  outside: boolean;
  /** Some note was longer than a slide may hold. */
  cut: boolean;
}

/**
 * Splits one text into notes. A line with just "Slide 3" starts that slide, a line with just
 * "---" starts the next one, and the text before either belongs to slide 1.
 */
export function splitNotes(text: string, slideCount: number): PastedNotes {
  const parts = new Map<number, string[]>();
  let slide = 1;
  for (const line of text.split(/\r\n?|\n/)) {
    const marker = /^\s*slide\s+(\d{1,4})\s*:?\s*$/i.exec(line);
    if (marker) slide = Number(marker[1]);
    else if (/^\s*-{3,}\s*$/.test(line)) slide++;
    else {
      const lines = parts.get(slide);
      if (lines) lines.push(line);
      else parts.set(slide, [line]);
    }
  }

  const result: PastedNotes = { notes: {}, outside: false, cut: false };
  for (const [number, lines] of parts) {
    const note = lines.join('\n').trim();
    if (note === '') continue;
    if (number < 1 || number > slideCount) {
      result.outside = true;
      continue;
    }
    if (note.length > LIMITS.notesPerSlide) result.cut = true;
    result.notes[number] = note.slice(0, LIMITS.notesPerSlide);
  }
  return result;
}
