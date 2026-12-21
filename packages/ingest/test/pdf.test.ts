/** The whole reading path except rendering, over real files and the real pdf.js. */
import { LIMITS, type DeckLink } from '@slidezap/protocol';
import { deckFinishSchema, deckPatchSchema } from '@slidezap/protocol/schemas';
import { describe, expect, it } from 'vitest';
import { makeLockedPdf, makeTestPdf } from '../../../scripts/make-test-pdf.mjs';
import { openDocument } from '../src/document.ts';
import { fingerprint, inspectPdf, readPdf } from '../src/index.ts';
import { readPages } from '../src/reader.ts';

const blob = (bytes: Uint8Array | string) => new Blob([bytes as BlobPart]);

async function pagesOf(bytes: Uint8Array, fallbackTitle?: (n: number) => string) {
  const opened = await openDocument(blob(bytes), {});
  if (!opened.ok) throw new Error(opened.reason);
  try {
    return await readPages(opened.pdf, { fallbackTitle });
  } finally {
    await opened.close();
  }
}

const onSlide = (links: DeckLink[], slide: number) =>
  links.filter((link) => link.slide === slide).map(({ label, url }) => [label, url]);

describe('inspectPdf', () => {
  it('counts the pages of a deck', async () => {
    expect(await inspectPdf(blob(await makeTestPdf({ pages: 3 })))).toEqual({ ok: true, pages: 3 });
  });

  it('refuses what is not a PDF', async () => {
    expect(await inspectPdf(blob('<html>not a deck</html>'))).toEqual({
      ok: false,
      reason: 'not_pdf',
    });
  });

  it('refuses more than 25 MB', async () => {
    const file = new Blob(['%PDF-1.7\n', new Uint8Array(LIMITS.deckBytes)]);
    expect(await inspectPdf(file)).toEqual({ ok: false, reason: 'too_big' });
  });

  it('refuses a password', async () => {
    expect(await inspectPdf(blob(makeLockedPdf()))).toEqual({ ok: false, reason: 'password' });
  });

  it('accepts 120 pages and refuses 121', async () => {
    const at = await inspectPdf(blob(await makeTestPdf({ pages: LIMITS.slidesPerDeck })));
    expect(at).toEqual({ ok: true, pages: 120 });
    const over = await inspectPdf(blob(await makeTestPdf({ pages: LIMITS.slidesPerDeck + 1 })));
    expect(over).toEqual({ ok: false, reason: 'too_many_pages' });
  });

  it.each(['%PDF-1.7\n', '%PDF-1.7\nnothing here\n%%EOF'])(
    'refuses a broken file',
    async (text) => {
      expect(await inspectPdf(blob(text))).toEqual({ ok: false, reason: 'corrupt' });
    },
  );
});

describe('readPdf', () => {
  it('passes refusals on', async () => {
    expect(await readPdf(blob('hello'))).toEqual({ ok: false, reason: 'not_pdf' });
    expect(await readPdf(blob(makeLockedPdf()))).toEqual({ ok: false, reason: 'password' });
  });

  it('says so when WebP cannot be produced', async () => {
    expect(await readPdf(blob(await makeTestPdf({ pages: 1 })))).toEqual({
      ok: false,
      reason: 'no_webp',
    });
  });

  it('honours an abort, before or while opening', async () => {
    const file = blob(await makeTestPdf({ pages: 1 }));
    const aborted = { ok: false, reason: 'aborted' };
    expect(await readPdf(file, { signal: AbortSignal.abort() })).toEqual(aborted);
    const controller = new AbortController();
    const pending = readPdf(file, { signal: controller.signal });
    controller.abort();
    expect(await pending).toEqual(aborted);
  });
});

describe('titles and links of a real file', () => {
  it('reads the titles, the proportions and the links', async () => {
    const { slides, links } = await pagesOf(await makeTestPdf({ pages: 10 }));
    expect(slides[0]).toEqual({ n: 1, title: 'Arborização urbana', w: 1920, h: 1080 });
    expect(slides[1]?.title).toBe('Escolha das espécies');
    expect(slides[9]?.title).toBe('Slide 10');
    expect(onSlide(links, 1)).toEqual([
      ['Guia de plantio', 'https://example.com/guia?pagina=1'],
      ['exemplo.org.br', 'https://exemplo.org.br/especies/1'],
      ['exemplo.org.br', 'https://exemplo.org.br/mapa'],
    ]);
    // The `javascript:` link and the one with a password are gone.
    expect(JSON.stringify(links)).not.toMatch(/javascript|visitante/);
    expect(onSlide(links, 2)).toEqual([
      ['Guia de plantio', 'https://example.com/guia?pagina=2'],
      ['exemplo.org.br', 'https://www.exemplo.org.br/'],
    ]);
    expect(links.map((link) => link.id)).toEqual(links.map((_, i) => `l${i + 1}`));
  });

  it('produces what the server accepts', async () => {
    const { slides, links } = await pagesOf(await makeTestPdf({ pages: 40 }));
    const finish = await deckFinishSchema['~standard'].validate({ slides });
    const patch = await deckPatchSchema['~standard'].validate({ rev: 0, links });
    expect([finish.issues, patch.issues]).toEqual([undefined, undefined]);
  });

  it('keeps the proportion of portrait pages and translates the fallback title', async () => {
    const bytes = await makeTestPdf({ pages: 10, portrait: true });
    const { slides, links } = await pagesOf(bytes, (n) => `Página ${n}`);
    // The box without text does not sit on any of the body text.
    expect(onSlide(links, 1)).toContainEqual(['exemplo.org.br', 'https://exemplo.org.br/mapa']);
    expect(slides[0]).toMatchObject({ w: 1080, h: 1920 });
    expect(slides[9]?.title).toBe('Página 10');
  });
});

describe('fingerprint', () => {
  it('is the SHA-256 of the file in hex', async () => {
    expect(await fingerprint(blob('abc'))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('is the same for the same generated deck', async () => {
    const [a, b] = await Promise.all([makeTestPdf({ pages: 2 }), makeTestPdf({ pages: 2 })]);
    expect(await fingerprint(blob(a))).toBe(await fingerprint(blob(b)));
  });
});
