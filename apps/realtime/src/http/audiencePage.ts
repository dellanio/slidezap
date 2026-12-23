/*
 * The audience page (`/j/:code`), with the card that apps like WhatsApp show for its link. The
 * page is the static one of the site, which carries a general card (`apps/web/scripts/card.ts`).
 */
import { parseCode } from '@slidezap/protocol';
import type { Env } from '../env.js';
import { roomStub } from '../room/open.js';
import type { Handler } from './router.js';

/** The page never waits longer than this for the room. Without an answer the card is general. */
const ROOM_WAIT_MS = 300;

/**
 * The title of a talk on air. Every other case is one and the same null. It counts no miss: the
 * page asks for the room as soon as it opens, and that one counts.
 */
async function titleOnAir(env: Env, code: string): Promise<string | null> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ROOM_WAIT_MS);
  });
  try {
    return await Promise.race([roomStub(env, code).cardTitle(), late]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** The choice of the site itself: neither language means English, and nothing said, Portuguese. */
function wantsEnglish(accepted: string | null): boolean {
  const languages = (accepted ?? '')
    .split(',')
    .map((part) => part.trim().toLowerCase().split(/[-;]/)[0] ?? '')
    .filter((language) => language !== '' && language !== '*');
  const spoken = languages.find((language) => language === 'pt' || language === 'en');
  return languages.length > 0 && spoken !== 'pt';
}

/** For an attribute value. The rewriter escapes the double quotes, and only them. */
const escaped = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

export const getAudiencePage: Handler = async ({ request, url, env }) => {
  const parsed = parseCode(url.pathname.split('/')[2] ?? '');
  const [page, title] = await Promise.all([
    env.ASSETS.fetch(request),
    parsed.ok && request.method === 'GET' ? titleOnAir(env, parsed.code) : null,
  ]);
  if (page.status !== 200) return page;

  const english = wantsEnglish(request.headers.get('accept-language'));
  const written = new HTMLRewriter()
    .on('meta[data-en]', {
      element(tag) {
        // Read and written as it stands in the HTML, entities and all.
        const text = tag.getAttribute('data-en');
        if (english && text !== null) tag.setAttribute('content', text);
        tag.removeAttribute('data-en');
      },
    })
    .on('meta[property="og:title"]', {
      element(tag) {
        if (title === null || !parsed.ok) return;
        tag.setAttribute('content', escaped(title));
        const address = `${env.APP_ORIGIN}/j/${parsed.code}`;
        tag.after(`<meta property="og:url" content="${address}" />`, { html: true });
      },
    })
    .transform(page);

  const response = new Response(written.body, written);
  // The same address now answers different pages, and the tag is of the static one.
  response.headers.delete('ETag');
  response.headers.append('Vary', 'Accept-Language');
  return response;
};
