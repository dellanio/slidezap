import { LIMITS } from '@slidezap/protocol';

/** Readers accept junk before the header, as long as it shows up this early. */
const HEADER_WINDOW = 1024;

/** The refusals that need neither pdf.js nor the whole file. */
export async function preflight(file: Blob): Promise<'not_pdf' | 'too_big' | null> {
  const head = await file.slice(0, HEADER_WINDOW).text();
  if (!head.includes('%PDF-')) return 'not_pdf';
  return file.size > LIMITS.deckBytes ? 'too_big' : null;
}
