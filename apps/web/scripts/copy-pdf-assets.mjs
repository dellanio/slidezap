// Copies the data files pdf.js fetches while reading a PDF (character maps, the standard fonts,
// image decoders and colour profiles) into `static/pdfjs/`, so they are served from our own
// origin. Runs before `dev` and `build`; the folder is not tracked.
import { cpSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// pdf.js is a dependency of the package that reads the PDF, not of the site.
const ingest = createRequire(new URL('../../../packages/ingest/package.json', import.meta.url));
const source = dirname(ingest.resolve('pdfjs-dist/package.json'));
const target = fileURLToPath(new URL('../static/pdfjs/', import.meta.url));

rmSync(target, { recursive: true, force: true });
for (const folder of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  cpSync(join(source, folder), join(target, folder), { recursive: true });
}
