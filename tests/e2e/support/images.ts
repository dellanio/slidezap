/*
 * Fictional slides for the tests, drawn on a canvas and encoded as WebP in the two sizes the
 * product serves. Drawn once per worker and reused.
 */
import { createHash } from 'node:crypto';
import { chromium, type Browser, type Page } from '@playwright/test';

export const SIZES = [1280, 1920] as const;
export type Size = (typeof SIZES)[number];

export interface SlideImageFile {
  size: Size;
  /** First 32 hex digits of the SHA-256 of the bytes. */
  hash: string;
  base64: string;
}

export interface SlideArt {
  n: number;
  title: string;
  w: number;
  h: number;
  images: SlideImageFile[];
}

const cache = new Map<string, SlideImageFile[]>();
let drawing: { browser: Browser; page: Page } | null = null;

// Always Chromium: not every engine can encode WebP from a canvas.
async function drawingPage(): Promise<Page> {
  if (!drawing) {
    const browser = await chromium.launch();
    drawing = { browser, page: await browser.newPage() };
  }
  return drawing.page;
}

export async function closeImageBrowser(): Promise<void> {
  const open = drawing;
  drawing = null;
  await open?.browser.close();
}

async function draw(page: Page, n: number, title: string): Promise<SlideImageFile[]> {
  const urls = await page.evaluate(
    ({ n, title, sizes }) => {
      const palettes = [
        ['#0f3d3e', '#e2dccc', '#f2a154'],
        ['#1d2d50', '#f6f1e9', '#7fc8a9'],
        ['#5b2a86', '#fdf4ff', '#ffd166'],
        ['#7a2e2e', '#fff5eb', '#f4a259'],
        ['#14452f', '#f1f7ee', '#b6d369'],
      ];
      return sizes.map((width) => {
        const height = (width * 9) / 16;
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('no 2d context');
        const [ground, ink, accent] = palettes[(n - 1) % palettes.length] as string[];
        const u = width / 1280;
        ctx.scale(u, u);
        ctx.fillStyle = ground as string;
        ctx.fillRect(0, 0, 1280, 720);
        ctx.fillStyle = accent as string;
        ctx.fillRect(80, 96, 120, 12);
        ctx.fillStyle = ink as string;
        ctx.font = '700 72px sans-serif';
        let line = '';
        let y = 210;
        for (const word of title.split(' ')) {
          const longer = line ? `${line} ${word}` : word;
          if (line && ctx.measureText(longer).width > 700) {
            ctx.fillText(line, 80, y);
            line = word;
            y += 84;
          } else {
            line = longer;
          }
        }
        ctx.fillText(line, 80, y, 1100);
        ctx.font = '400 30px sans-serif';
        ctx.fillText('Encontro fictício de urbanismo', 80, 640);
        ctx.textAlign = 'right';
        ctx.fillText(String(n).padStart(2, '0'), 1200, 640);
        // A small chart, different on each slide, so that two slides never look alike.
        for (let i = 0; i < 5; i += 1) {
          const bar = 60 + ((n * 53 + i * 71) % 240);
          ctx.fillStyle = (i === n % 5 ? accent : ink) as string;
          ctx.fillRect(840 + i * 74, 560 - bar, 50, bar);
        }
        return canvas.toDataURL('image/webp', 0.82);
      });
    },
    { n, title, sizes: [...SIZES] },
  );

  return SIZES.map((size, i) => {
    const url = urls[i] ?? '';
    if (!url.startsWith('data:image/webp;base64,')) throw new Error('the canvas did not give WebP');
    const base64 = url.slice(url.indexOf(',') + 1);
    const hash = createHash('sha256')
      .update(Buffer.from(base64, 'base64'))
      .digest('hex')
      .slice(0, 32);
    return { size, hash, base64 };
  });
}

export async function slideArt(titles: readonly string[]): Promise<SlideArt[]> {
  const page = await drawingPage();
  const slides: SlideArt[] = [];
  for (const [index, title] of titles.entries()) {
    const n = index + 1;
    const key = `${n}:${title}`;
    let images = cache.get(key);
    if (!images) {
      images = await draw(page, n, title);
      cache.set(key, images);
    }
    slides.push({ n, title, w: 1920, h: 1080, images });
  }
  return slides;
}
