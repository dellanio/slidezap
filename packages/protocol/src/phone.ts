/**
 * The phone layout of a presentation: what was read from each slide, and how the phones of the
 * audience show it. The big screen never uses any of this: it always shows the slide itself.
 */

export const PHONE_LAYOUTS = ['poster', 'magazine', 'cinema', 'tiles', 'focus'] as const;
export type PhoneLayout = (typeof PHONE_LAYOUTS)[number];

export const PHONE_LIMITS = {
  title: 160,
  text: 240,
  detail: 400,
  paragraph: 700,
  paragraphs: 4,
  items: 12,
  /** Lines under an item. */
  details: 6,
  rows: 12,
  /** Values of a table row, besides its name. */
  cells: 3,
  points: 12,
  value: 16,
  note: 240,
  /** All the slides of a presentation, as JSON. */
  bytes: 200 * 1024,
} as const;

/** A piece of the slide image, in fractions of its width and height. */
export interface PhotoCrop {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PhoneItem {
  text: string;
  detail?: string[];
}

export type PhoneContent =
  | { kind: 'cover'; title: string; subtitle?: string; text?: string }
  | { kind: 'text'; title: string; paragraphs: string[]; photo?: PhotoCrop; note?: string }
  | {
      kind: 'topics';
      title: string;
      /** What comes before the list. */
      lead?: string;
      items: PhoneItem[];
      numbered?: boolean;
      photo?: PhotoCrop;
      note?: string;
    }
  | { kind: 'number'; value: string; text: string; title?: string; note?: string }
  | {
      kind: 'table';
      title: string;
      /** One per column, the names included. */
      head: string[];
      rows: { name: string; cells: string[] }[];
      note?: string;
    }
  | {
      kind: 'chart';
      title: string;
      points: { name: string; value: number; label: string }[];
      note?: string;
    }
  | { kind: 'sides'; title: string; sides: { name: string; items: string[] }[]; note?: string }
  | { kind: 'quote'; text: string; author?: string };

export type PhoneKind = PhoneContent['kind'];

/** Every colour is `#rrggbb`. Text over any of them takes the colour given by `ink`. */
export interface PhoneColors {
  /** The colour of the presentation. */
  strong: string;
  second: string;
  /** Stands out on `night`. */
  glow: string;
  /** A light ground. */
  soft: string;
  /** Dark blocks, and text on light grounds. */
  dark: string;
  /** Almost black. */
  night: string;
}

/** One palette for each classic scheme of the colour wheel. */
export const PALETTES = {
  /** Complementary: opposite hues. */
  beach: {
    strong: '#0a5fa8',
    second: '#f7931e',
    glow: '#ffc069',
    soft: '#dceefb',
    dark: '#0b2540',
    night: '#07111d',
  },
  /** Analogous: neighbouring hues. */
  sunset: {
    strong: '#a3154f',
    second: '#f0661f',
    glow: '#ffc145',
    soft: '#ffe9dc',
    dark: '#3a0b26',
    night: '#15060e',
  },
  /** Triadic: three hues at equal distances. */
  carnival: {
    strong: '#5b21b6',
    second: '#0b7f56',
    glow: '#ffb020',
    soft: '#eee6fb',
    dark: '#22104a',
    night: '#0d071e',
  },
  /** Split-complementary: a hue and the two beside its opposite. */
  garden: {
    strong: '#0f6b45',
    second: '#c2255c',
    glow: '#ffab91',
    soft: '#e1f2e8',
    dark: '#0b3323',
    night: '#05140e',
  },
  /** Monochromatic: one hue, from light to dark. */
  ocean: {
    strong: '#0b6e7f',
    second: '#0a4652',
    glow: '#7fe0e8',
    soft: '#dbf2f4',
    dark: '#06303a',
    night: '#031316',
  },
} as const satisfies Record<string, PhoneColors>;

export type PaletteName = keyof typeof PALETTES;
/** `slides` takes the colours found in the PDF. */
export const PHONE_PALETTES = ['slides', ...(Object.keys(PALETTES) as PaletteName[])] as const;
export type PhonePalette = 'slides' | PaletteName;

/** For a PDF without any colour of its own. */
export const PLAIN_COLORS: PhoneColors = {
  strong: '#2f3b52',
  second: '#1a2233',
  glow: '#b9c6de',
  soft: '#e9edf3',
  dark: '#1a2233',
  night: '#0b0d12',
};

/** What the presenter keeps with a presentation. */
export interface DeckPhone {
  /** Null while the phones show the slide as it is in the PDF. */
  layout: PhoneLayout | null;
  palette: PhonePalette;
  /** The colours found in the PDF. */
  own: PhoneColors;
  /** Only the slides that could be read; the others go as pictures. */
  slides: { n: number; content: PhoneContent }[];
  /** Slides that could be read, but which the presenter wants as pictures. */
  pictures: number[];
}

/** What an open room holds: only what the phones are going to need. */
export interface RoomPhone {
  layout: PhoneLayout;
  colors: PhoneColors;
  /** By slide number. A slide that is missing here is shown as a picture. */
  slides: Record<string, PhoneContent>;
}

export const colorsOf = ({ palette, own }: Pick<DeckPhone, 'palette' | 'own'>): PhoneColors =>
  palette === 'slides' ? own : PALETTES[palette];

/** Null when the phones are to show the slides as they are in the PDF. */
export function roomPhone(phone: DeckPhone | null, slideCount: number): RoomPhone | null {
  if (!phone?.layout) return null;
  const shown = phone.slides.filter(({ n }) => n <= slideCount && !phone.pictures.includes(n));
  return {
    layout: phone.layout,
    colors: colorsOf(phone),
    slides: Object.fromEntries(shown.map(({ n, content }) => [String(n), content])),
  };
}

// ---------------------------------------------------------------- contrast

const channel = (hex: string, at: number) => {
  const value = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
};

/** Relative luminance of `#rrggbb`, as WCAG defines it. */
export const luminance = (hex: string): number =>
  0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5);

export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** The colour of the text over `ground`: white or `night`, whichever reads better. */
export const ink = (ground: string, { night }: Pick<PhoneColors, 'night'>): string =>
  contrast('#ffffff', ground) >= contrast(night, ground) ? '#ffffff' : night;
