/**
 * What a slide says, told by rules from where its text and drawings are. The one promise is that
 * nothing goes missing: when a rule cannot place every word and every drawing, there is no
 * content, and the phones show the slide as a picture.
 */
import {
  PHONE_LIMITS,
  type PhoneContent,
  type PhoneItem,
  type PhotoCrop,
} from '@slidezap/protocol';
import { area, around, bottom, clusters, holds, intersect, right, type Box } from './geometry.js';
import {
  byBaseline,
  columnsOf,
  isColumn,
  isGrid,
  paragraphsOf,
  rowsOf,
  textOf,
  type Paragraph,
} from './flow.js';
import { cardsOf, chartOf, isAmount, tableOf } from './grids.js';
import { flat, itemOf, listOf, type Group } from './lists.js';
import type { PageParts, TextLine } from './page.js';

interface Reading {
  content: PhoneContent;
  /** Bullets and numbers that the content does not repeat. */
  dropped?: string[];
  region?: Box;
}

const LETTER = /\p{L}/u;
const weightOf = (lines: TextLine[]) => lines.reduce((sum, line) => sum + line.text.length, 0);

/** The font size most of the letters have. */
function commonSize(lines: TextLine[]): number {
  const sorted = [...lines].sort((a, b) => a.size - b.size);
  let left = weightOf(lines) / 2;
  return sorted.find((line) => (left -= line.text.length) <= 0)?.size ?? 0;
}

// ---------------------------------------------------------------- title and small print

interface Split {
  title: TextLine[];
  body: TextLine[];
  /** Small print, and what stands above the title. */
  note: TextLine[];
}

/** The largest text that stands alone in its row. Larger text below it is part of the content. */
function titleLines(lines: TextLine[]): TextLine[] | null {
  const sizes = [...new Set(lines.map((line) => line.size))].sort((a, b) => b - a);
  for (const size of sizes) {
    const same = lines
      .filter((line) => line.size <= size && line.size >= size * 0.95)
      .sort(byBaseline);
    const [first] = same;
    if (!first || rowsOf(same)[0]?.length !== 1) continue;
    if (lines.some((line) => line.size > size && line.baseline < first.baseline)) return null;
    const block = [first];
    for (const line of same.slice(1)) {
      const last = block.at(-1) as TextLine;
      const below = line.baseline - last.baseline <= size * 1.6;
      if (below && line.x < right(last) && right(line) > last.x) block.push(line);
    }
    if (!block.some((line) => LETTER.test(line.text))) continue;
    return block.length <= 4 && textOf(block).length <= PHONE_LIMITS.title ? block : null;
  }
  return null;
}

/** Sources and remarks at the bottom, in smaller letters than the rest. */
function smallPrint(lines: TextLine[], page: PageParts): TextLine[] {
  const low = lines.filter((line) => line.y > page.height * 0.82);
  const common = commonSize(lines.filter((line) => !low.includes(line)));
  return low.filter((line) => line.size <= Math.max(common * 0.85, page.height * 0.022));
}

function splitPage(page: PageParts): Split | null {
  const title = titleLines(page.lines);
  if (!title) return null;
  const top = Math.min(...title.map((line) => line.y));
  const rest = page.lines.filter((line) => !title.includes(line));
  const above = rest.filter((line) => line.baseline <= top + line.size * 0.2);
  if (above.length > 2) return null;
  const below = rest.filter((line) => !above.includes(line));

  const foot = smallPrint(below, page);
  const body = below.filter((line) => !foot.includes(line));
  const lowest = Math.max(...body.map(bottom), 0);
  // Small text at the bottom is only small print when nothing else is down there.
  if (foot.some((line) => line.y < lowest - line.size)) return { title, body: below, note: above };
  return { title, body, note: [...above, ...foot] };
}

// ---------------------------------------------------------------- drawings

const DECORATION = 0.025;

/** The drawings of a slide that mean something, or null when they cannot be told from the text. */
function figuresOf(page: PageParts): Box[] | null {
  const whole = page.width * page.height;
  const edge = page.width * 0.012;
  const touchesEdge = (box: Box) =>
    box.x <= edge ||
    box.y <= edge ||
    right(box) >= page.width - edge ||
    bottom(box) >= page.height - edge;

  const pieces: Box[] = [];
  const template: Box[] = [];
  for (const shape of page.shapes) {
    const holdsText = page.lines.some((line) => holds(shape, line));
    if (shape.kind === 'image') {
      const ground = shape.repeated && area(shape) >= whole * 0.85;
      if (ground) continue;
      // Words over a photo only make sense with the photo.
      if (holdsText) return null;
    } else {
      if (area(shape) >= whole * 0.85) continue;
      if (shape.simple && holdsText) continue;
    }
    if (shape.repeated) {
      template.push(shape);
      continue;
    }
    if (shape.kind === 'image') {
      pieces.push(shape);
      continue;
    }
    if (Math.min(shape.w, shape.h) < page.height * 0.012) continue;
    if (shape.simple && touchesEdge(shape)) continue;
    pieces.push(shape);
  }
  const groups = clusters(pieces, page);
  const small = groups.filter((group) => area(group) < whole * DECORATION);
  if (small.reduce((sum, group) => sum + area(group), 0) > whole * 0.1) return null;
  const figures = groups.filter((group) => !small.includes(group));
  return figures.map((figure) => grown(figure, template));
}

/** A drawing that changes a little from slide to slide is still one drawing. */
function grown(figure: Box, template: Box[]): Box {
  const left = new Set(template);
  let whole = figure;
  for (let found = true; found;) {
    found = false;
    for (const box of left) {
      const shared = intersect(whole, box);
      if (!shared || area(shared) < Math.min(area(whole), area(box)) * 0.2) continue;
      whole = around([whole, box]);
      left.delete(box);
      found = true;
    }
  }
  return whole;
}

/** Moves one edge of the picture so that it does not cut through a line of text. */
function clearOf(figure: Box, line: TextLine): Box | null {
  const shared = intersect(figure, line);
  if (!shared || area(shared) === 0) return figure;
  const edges = [
    { ...figure, x: right(line), w: right(figure) - right(line) },
    { ...figure, w: line.x - figure.x },
    { ...figure, y: bottom(line), h: bottom(figure) - bottom(line) },
    { ...figure, h: line.y - figure.y },
  ].filter((box) => box.w > 0 && box.h > 0 && area(box) >= area(figure) * 0.8);
  return edges.sort((a, b) => area(b) - area(a))[0] ?? null;
}

function cropOf(figure: Box, page: PageParts): PhotoCrop | null {
  let seen = intersect(figure, { x: 0, y: 0, w: page.width, h: page.height });
  for (const line of page.lines) seen = seen && clearOf(seen, line);
  if (!seen) return null;
  const round = (value: number) => Math.round(Math.min(1, Math.max(0, value)) * 1e4) / 1e4;
  return {
    x: round(seen.x / page.width),
    y: round(seen.y / page.height),
    w: round(seen.w / page.width),
    h: round(seen.h / page.height),
  };
}

// ---------------------------------------------------------------- kinds of slide

const OPENING = /^[“”"«„]\s*/u;
const CLOSING = /\s*[“”"»]([.!?]?)$/u;

function quoteOf(title: TextLine[], body: TextLine[]): Reading | null {
  const text = textOf(title);
  if (!OPENING.test(text) || body.length > 2) return null;
  const author = textOf([...body].sort(byBaseline)).replace(/^[-–—]\s*/u, '');
  return {
    content: {
      kind: 'quote',
      text: text.replace(OPENING, '').replace(CLOSING, '$1'),
      ...(author && { author }),
    },
  };
}

/** One huge number and what it means. */
function numberOf(page: PageParts): Reading | null {
  const [big, next] = [...page.lines].sort((a, b) => b.size - a.size);
  if (!big || !next || !isAmount(big.text) || big.size < next.size * 1.6) return null;
  const rest = page.lines.filter((line) => line !== big);
  const above = rest.filter((line) => line.baseline < big.y + big.size * 0.3);
  const below = rest.filter((line) => !above.includes(line));
  const foot = smallPrint(below, page);
  const text = below.filter((line) => !foot.includes(line));
  const [title, body] = text.length > 0 ? [above, text] : [[], above];
  if (body.length === 0 || ![title, body].every((lines) => isColumn(lines, page.width)))
    return null;
  return {
    content: {
      kind: 'number',
      value: big.text,
      text: textOf(body.sort(byBaseline)),
      ...(title.length > 0 && { title: textOf(title.sort(byBaseline)) }),
      ...(foot.length > 0 && { note: textOf(foot.sort(byBaseline)) }),
    },
  };
}

const words = (text: string) => text.split(' ').length;

/** "Before" and "After" may have a bullet too: they are the shortest and come first. */
function titledByFirst(group: Group): { name: string; items: string[] } | null {
  const [name = '', ...items] = flat(group);
  if (group.head.length > 0 || items.length < 2 || words(name) > 2) return null;
  const isTitle = name.endsWith(':') || items.every((item) => words(item) > words(name));
  return isTitle ? { name, items } : null;
}

function readList(title: string, body: TextLine[], page: PageParts): Reading | null {
  const list = listOf(body, page.width);
  if (!list) return null;
  const { columns, numbered, dropped } = list;
  const groups = columns.flat();
  const [first] = groups;
  const headed = groups.every((group) => group.head.length > 0);
  const reading = (content: PhoneContent) => ({ content, dropped });

  if (groups.length === 1 && first?.items.length === 1 && first.head.length === 0) {
    return reading({ kind: 'text', title, paragraphs: flat(first) });
  }
  if (groups.length === 1 && first) {
    const lead = textOf(first.head);
    const items = first.items.map(itemOf);
    return reading({
      kind: 'topics',
      title,
      ...(lead && { lead }),
      items,
      ...(numbered && { numbered }),
    });
  }
  const titled = columns.length === 2 && !numbered ? groups.map(titledByFirst) : [];
  if (titled.length === 2 && titled.every((side) => side !== null)) {
    return reading({ kind: 'sides', title, sides: titled });
  }
  // One list that did not fit in a single column.
  if (groups.every((group) => group.head.length === 0)) {
    const items = groups.flatMap((group) => group.items.map(itemOf));
    return reading({ kind: 'topics', title, items, ...(numbered && { numbered }) });
  }
  if (!headed || numbered) return null;
  if (groups.length === 2) {
    const sides = groups.map((group) => ({ name: textOf(group.head), items: flat(group) }));
    return reading({ kind: 'sides', title, sides });
  }
  const items = groups.map((group) => ({ text: textOf(group.head), detail: flat(group) }));
  return reading({ kind: 'topics', title, items });
}

const HEAD_LENGTH = 80;

/** Blocks side by side: cards, columns or steps. */
function readBlocks(
  title: string,
  blocks: TextLine[][],
  page: PageParts,
  lead: string,
): Reading | null {
  if (blocks.length < 2 || !blocks.every((block) => isColumn(block, page.width))) return null;
  let columns = blocks.map((block) => paragraphsOf(block, page.width));
  const numerals = columns.map(([head]) => head?.text ?? '');
  const numbered =
    columns.every((column) => column.length > 1) &&
    numerals.every(
      (text, i) => /^0?\d{1,2}[.)ºª]?$/u.test(text) && Number.parseInt(text, 10) === i + 1,
    );
  if (numbered) columns = columns.map((column) => column.slice(1));
  const dropped = numbered ? numerals : [];

  if (columns.some(([head]) => (head?.text.length ?? 0) > HEAD_LENGTH)) {
    const paragraphs = columns.flat().map((paragraph) => paragraph.text);
    if (numbered || lead || blocks.length > 2) return null;
    return { content: { kind: 'text', title, paragraphs } };
  }
  const items: PhoneItem[] = columns.map(([head, ...rest]) => ({
    text: head?.text ?? '',
    ...(rest.length > 0 && { detail: rest.map((paragraph) => paragraph.text) }),
  }));
  if (items.length === 2 && !lead && !numbered && items.every((item) => item.detail)) {
    const sides = items.map((item) => ({ name: item.text, items: item.detail ?? [] }));
    return { content: { kind: 'sides', title, sides } };
  }
  return {
    content: { kind: 'topics', title, ...(lead && { lead }), items, ...(numbered && { numbered }) },
    dropped,
  };
}

/** Columns, below an introduction that may span all of them. */
function readColumns(title: string, body: TextLine[], page: PageParts): Reading | null {
  const rows = rowsOf(body);
  const start = rows.findIndex((row) => row.length > 1);
  if (start === -1) return null;
  for (let skipped = 0; skipped <= Math.min(start, 3); skipped++) {
    const lead = rows.slice(0, skipped).flat();
    const blocks = columnsOf(rows.slice(skipped).flat(), page.width * 0.015);
    if (blocks.length < 2) continue;
    return isGrid(blocks) ? null : readBlocks(title, blocks, page, textOf(lead));
  }
  return null;
}

const short = (paragraphs: Paragraph[], length: number) =>
  paragraphs.every((paragraph) => paragraph.text.length <= length);

function readText(title: string, split: Split, page: PageParts, alone: boolean): Reading | null {
  const paragraphs = split.body.length > 0 ? paragraphsOf(split.body, page.width) : [];
  const texts = paragraphs.map((paragraph) => paragraph.text);
  const [subtitle, ...others] = texts;
  const titleTop = Math.min(...split.title.map((line) => line.y));
  // The first slide, and the ones that open a part of the talk.
  const opening =
    alone &&
    paragraphs.length <= 4 &&
    short(paragraphs, PHONE_LIMITS.title) &&
    (page.n === 1 ||
      paragraphs.length === 0 ||
      (paragraphs.length <= 2 && titleTop > page.height * 0.3));
  if (opening) {
    return {
      content: {
        kind: 'cover',
        title,
        ...(subtitle && { subtitle }),
        ...(others.length > 0 && { text: others.join(' · ') }),
      },
    };
  }
  if (texts.length > PHONE_LIMITS.paragraphs) {
    if (!short(paragraphs, 120)) return null;
    return { content: { kind: 'topics', title, items: texts.map((text) => ({ text })) } };
  }
  return { content: { kind: 'text', title, paragraphs: texts } };
}

function recognise(page: PageParts): Reading | null {
  if (page.lines.length === 0 || page.tilted) return null;
  const figures = figuresOf(page);
  if (!figures) return null;

  const split = splitPage(page);
  const number = numberOf(page);
  if (number) return figures.length === 0 ? number : null;
  if (!split) return null;
  const { body } = split;
  const title = textOf(split.title);

  const plain = (): Reading | null => {
    if (body.length === 0) return readText(title, split, page, figures.length === 0);
    const list = readList(title, body, page);
    if (list) return list;
    const cards = cardsOf(body, page);
    if (cards) return readBlocks(title, cards, page, '');
    if (isColumn(body, page.width)) return readText(title, split, page, figures.length === 0);
    return readColumns(title, body, page);
  };
  const reading =
    quoteOf(split.title, body) ??
    tableOf(title, body, page) ??
    chartOf(title, body, page) ??
    plain();
  if (!reading) return null;

  const { content, region } = reading;
  const outside = figures.filter((figure) => !region || !holds(region, figure));
  if (outside.length > 0) {
    const [figure] = outside;
    if (outside.length > 1 || !figure || (content.kind !== 'text' && content.kind !== 'topics'))
      return null;
    const photo = cropOf(figure, page);
    if (!photo) return null;
    content.photo = photo;
  }
  const note = split.note.map((line) => line.text).join(' · ');
  if (note) {
    if (content.kind === 'quote') return null;
    if (content.kind === 'cover') content.text = [content.text, note].filter(Boolean).join(' · ');
    else content.note = note;
  }
  return reading;
}

// ---------------------------------------------------------------- the promise

const strings = (value: unknown, key = ''): string[] => {
  if (typeof value === 'string') return key === 'kind' ? [] : [value];
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([name, inner]) => strings(inner, name));
};
const letters = (texts: string[]) =>
  [...texts.join('')]
    .filter((char) => /[\p{L}\p{N}]/u.test(char))
    .sort()
    .join('');

function fits(content: PhoneContent): boolean {
  const { title, text, detail, paragraph, items, details, rows, value, note } = PHONE_LIMITS;
  const within = (texts: (string | undefined)[], max: number) =>
    texts.every((candidate) => (candidate?.length ?? 0) <= max);
  if ('title' in content && !within([content.title], title)) return false;
  if ('note' in content && !within([content.note], note)) return false;
  switch (content.kind) {
    case 'cover':
      return within([content.subtitle], title) && within([content.text], detail);
    case 'text':
      return (
        content.paragraphs.length <= PHONE_LIMITS.paragraphs &&
        within(content.paragraphs, paragraph)
      );
    case 'topics':
      return (
        content.items.length >= 2 &&
        content.items.length <= items &&
        within([content.lead], detail) &&
        content.items.every(
          (item) =>
            within([item.text, ...(item.detail ?? [])], text) &&
            (item.detail?.length ?? 0) <= details,
        )
      );
    case 'number':
      return within([content.value], value) && within([content.text], detail);
    case 'table':
      return (
        content.rows.length <= rows &&
        within([...content.head, ...content.rows.flatMap((row) => [row.name, ...row.cells])], title)
      );
    case 'chart':
      return content.points.every(
        (point) => within([point.name], title) && within([point.label], value),
      );
    case 'sides':
      return content.sides.every(
        (side) =>
          within([side.name], title) && side.items.length <= items && within(side.items, text),
      );
    case 'quote':
      return within([content.text], detail) && within([content.author], title);
  }
}

export function classify(page: PageParts): PhoneContent | null {
  const reading = recognise(page);
  if (!reading || !fits(reading.content)) return null;
  const told = letters([...strings(reading.content), ...(reading.dropped ?? [])]);
  return told === letters(page.lines.map((line) => line.text)) ? reading.content : null;
}
