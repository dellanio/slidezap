/** The colours of a presentation, taken from what is painted on its pages. */
import { contrast, ink, luminance, PLAIN_COLORS, type PhoneColors } from '@slidezap/protocol';
import { area } from './geometry.js';
import type { PageParts } from './page.js';

type Rgb = [number, number, number];

const parse = (hex: string): Rgb =>
  [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)) as Rgb;
const format = (rgb: Rgb) =>
  `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

const mix = (from: string, to: string, share: number): string => {
  const target = parse(to);
  return format(parse(from).map((v, i) => v + ((target[i] ?? 0) - v) * share) as Rgb);
};

/** Moves `color` towards `to`, only as far as `done` asks for. */
function towards(color: string, to: string, done: (color: string) => boolean): string {
  for (let step = 0; step < 50; step++) {
    const mixed = mix(color, to, step / 50);
    if (done(mixed)) return mixed;
  }
  return to;
}

/** Hue in degrees, and how far from grey: 0 for greys, 1 for pure colours. */
function tint(hex: string): { hue: number; chroma: number } {
  const [r, g, b] = parse(hex).map((v) => v / 255) as Rgb;
  const max = Math.max(r, g, b);
  const chroma = max - Math.min(r, g, b);
  if (chroma === 0) return { hue: 0, chroma };
  const sector =
    max === r
      ? ((g - b) / chroma + 6) % 6
      : max === g
        ? (b - r) / chroma + 2
        : (r - g) / chroma + 4;
  return { hue: sector * 60, chroma };
}

const hueDistance = (a: string, b: string) => {
  const distance = Math.abs(tint(a).hue - tint(b).hue);
  return Math.min(distance, 360 - distance);
};

/** A letter weighs little next to a filled shape, but titles in colour still count. */
const LETTER = 0.02;
/** The ground of the slides says less about their colours than what stands out on it. */
const LARGEST_SHAPE = 0.2;

function weigh(pages: PageParts[]): [string, number][] {
  const weights = new Map<string, number>();
  const add = (color: string, weight: number) =>
    weights.set(color, (weights.get(color) ?? 0) + weight);
  for (const { width, height, shapes, letters } of pages) {
    for (const shape of shapes) {
      if (shape.color)
        add(shape.color, Math.min(LARGEST_SHAPE, area(shape) / (width * height)) * 10);
    }
    for (const [color, count] of Object.entries(letters)) add(color, count * LETTER);
  }
  return [...weights].filter(([color]) => /^#[0-9a-f]{6}$/.test(color)).sort((a, b) => b[1] - a[1]);
}

/** Six colours that work together and can be read, from the two that mark the presentation most. */
export function colorsFromPages(pages: PageParts[]): PhoneColors {
  const marked = weigh(pages)
    .map(([color, weight]) => ({ color, weight: weight * tint(color).chroma }))
    .filter(({ color }) => tint(color).chroma >= 0.18 && luminance(color) > 0.01)
    .sort((a, b) => b.weight - a.weight);
  const main = marked[0]?.color;
  if (!main) return PLAIN_COLORS;

  const strong = towards(main, '#000000', (c) => contrast(c, '#ffffff') >= 4.6);
  const night = towards(mix(strong, '#000000', 0.5), '#000000', (c) => luminance(c) <= 0.006);
  const other = marked.find(({ color }) => hueDistance(color, main) >= 25)?.color;
  const readable = (c: string) => contrast(ink(c, { night }), c) >= 4.6;
  const soft = towards(main, '#ffffff', (c) => luminance(c) >= 0.78);
  return {
    strong,
    second: towards(other ?? mix(strong, '#000000', 0.35), '#000000', readable),
    glow: towards(other ?? main, '#ffffff', (c) => contrast(c, night) >= 8),
    soft,
    dark: towards(strong, '#000000', (c) => contrast(c, soft) >= 8 && contrast(c, '#ffffff') >= 8),
    night,
  };
}
