import { describe, expect, it, vi } from 'vitest';

const pdfjs = vi.hoisted(() => ({ loaded: false }));

vi.mock('pdfjs-dist/legacy/build/pdf.mjs', () => {
  pdfjs.loaded = true;
  return {};
});

describe('the package index', () => {
  it('does not load pdf.js until a PDF has to be opened', async () => {
    const { inspectPdf, readPdf } = await import('../src/index.ts');
    await inspectPdf(new Blob(['nope']));
    await readPdf(new Blob(['nope']));
    expect(pdfjs.loaded).toBe(false);
  });
});
