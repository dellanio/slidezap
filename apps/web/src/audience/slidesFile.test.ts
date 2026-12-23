import type { PublicState } from '@slidezap/protocol';
import { PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import { pdfOf, type PdfPage } from './pdf.ts';
import { pdfName, slidesPdf, type Studio } from './slidesFile.ts';

const page = (mark: string, width = 1920, height = 1080): PdfPage => ({
  jpeg: new Blob([mark]),
  width,
  height,
});

const open = async (blob: Blob) =>
  PDFDocument.load(await blob.arrayBuffer(), { updateMetadata: false });

/** The bytes of the picture each page draws, in order. */
function pictures(file: PDFDocument): string[] {
  return file.getPages().map((each) => {
    const images = each.node.Resources()?.lookup(PDFName.of('XObject'));
    const picture = (images as unknown as { lookup(name: PDFName): unknown }).lookup(
      PDFName.of('Im'),
    ) as PDFRawStream;
    return new TextDecoder().decode(picture.contents);
  });
}

function ended(count: number, patch: Partial<PublicState> = {}): PublicState {
  return {
    status: 'ended',
    code: 'K7QM',
    deckId: 'deck1',
    title: 'Cidades que esfriam',
    author: null,
    theme: 'ultravioleta',
    reactions: ['clap'],
    slide: count,
    maxSlideReached: count,
    shareOn: true,
    blackout: false,
    slides: Array.from({ length: count }, (_, i) => ({
      n: i + 1,
      title: `S${i + 1}`,
      w: 1920,
      h: 1080,
      h1280: `small${i + 1}`,
      h1920: `large${i + 1}`,
    })),
    links: [],
    poll: null,
    linksUntil: null,
    download: true,
    ...patch,
  };
}

/** Pictures are their own address, so a page says where it came from. */
const studio = (over: Partial<Studio<string>> = {}): Studio<string> => ({
  load: async (url) => url,
  paint: async (url) => page(url),
  wait: async () => {},
  ...over,
});

describe('the PDF of the slides', () => {
  it('has a page for each picture, in its own shape, and the title of the talk', async () => {
    const blob = pdfOf('Árvores & sombra: 🌳', [page('one'), page('two', 1080, 1920)]);
    expect(blob.type).toBe('application/pdf');
    const file = await open(blob);
    expect(file.getTitle()).toBe('Árvores & sombra: 🌳');
    expect(file.getPages().map((each) => each.getSize())).toEqual([
      { width: 960, height: 540 },
      { width: 540, height: 960 },
    ]);
    expect(pictures(file)).toEqual(['one', 'two']);
  });

  it('says where each of its parts starts, as readers without repair need', async () => {
    const text = new TextDecoder('latin1').decode(
      await pdfOf('T', [page('one'), page('two')]).arrayBuffer(),
    );
    const start = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(text)?.[1]);
    expect(text.slice(start, start + 5)).toBe('xref\n');
    const entries = [...text.slice(start).matchAll(/^(\d{10}) \d{5} n \n/gm)].map(([, at]) =>
      Number(at),
    );
    expect(entries).toHaveLength(9);
    entries.forEach((at, i) => {
      const head = `${i + 1} 0 obj\n`;
      expect(text.slice(at, at + head.length)).toBe(head);
    });
  });
});

describe('making the file on the phone', () => {
  it('uses the larger picture of each slide shown, in order, and counts them', async () => {
    const progress: number[] = [];
    const blob = await slidesPdf(ended(6), (done) => progress.push(done), studio());
    expect(pictures(await open(blob))).toEqual(
      [1, 2, 3, 4, 5, 6].map((n) => `/img/deck1/large${n}`),
    );
    expect(progress).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('asks for a few pictures at a time and paints them one by one', async () => {
    let loading = 0;
    let painting = 0;
    let most = 0;
    const slow = <T>(value: T) => new Promise<T>((done) => setTimeout(done, 1, value));
    await slidesPdf(
      ended(12),
      () => {},
      studio({
        load: async (url) => {
          most = Math.max(most, (loading += 1));
          await slow(null);
          loading -= 1;
          return url;
        },
        paint: async (url) => {
          expect((painting += 1)).toBe(1);
          await slow(null);
          painting -= 1;
          return page(url);
        },
      }),
    );
    expect(most).toBeGreaterThan(1);
    expect(most).toBeLessThanOrEqual(4);
  });

  it('tries a picture again when the network fails, and gives up in the end', async () => {
    const failures = new Map([['/img/deck1/large2', 2]]);
    const load = vi.fn(async (url: string) => {
      const left = failures.get(url) ?? 0;
      if (left > 0) {
        failures.set(url, left - 1);
        throw new Error('offline');
      }
      return url;
    });
    const blob = await slidesPdf(ended(3), () => {}, studio({ load }));
    expect((await open(blob)).getPageCount()).toBe(3);

    failures.set('/img/deck1/large3', Infinity);
    await expect(slidesPdf(ended(3), () => {}, studio({ load }))).rejects.toThrow('offline');
  });

  it('names the file after the talk, without what a file name cannot have', () => {
    expect(pdfName('Cidades que esfriam')).toBe('Cidades que esfriam.pdf');
    expect(pdfName(' a/b\\c: "d"? <e>|*\n.. ')).toBe('a b c d e.pdf');
    expect(pdfName('???')).toBe('SlideZap.pdf');
  });
});
