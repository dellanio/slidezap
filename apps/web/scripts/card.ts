/**
 * The card that apps like WhatsApp show for the link of a room, written into the audience page.
 * They run no script, so it has to be in the HTML. The Worker puts the title of an open room over
 * the general one and picks the language: the English is in `data-en`, so that the words stay
 * here (see `apps/realtime/src/http/audiencePage.ts`).
 */
import en from '../src/lib/i18n/card/en.ts';
import ptBR from '../src/lib/i18n/card/pt-BR.ts';
import siteEn from '../src/lib/i18n/site/en.ts';
import site from '../src/lib/i18n/site/pt-BR.ts';

const escaped = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

function meta(name: string, content: string, english?: string): string {
  const key = name.startsWith('og:') ? 'property' : 'name';
  const translated = english === undefined ? '' : ` data-en="${escaped(english)}"`;
  return `<meta ${key}="${name}" content="${escaped(content)}"${translated} />`;
}

/** `origin` is the address of the site, with no trailing slash: apps need a full one. */
export function withCard(html: string, origin: string): string {
  const tags = [
    meta('og:type', 'website'),
    meta('og:site_name', 'SlideZap'),
    meta('og:title', ptBR.title, en.title),
    meta('og:description', ptBR.description, en.description),
    meta('og:locale', site.ogLocale, siteEn.ogLocale),
    // Never a slide: a card stays in the conversation, out of reach of who presents.
    meta('og:image', `${origin}/og.png`),
    meta('og:image:width', '1200'),
    meta('og:image:height', '630'),
    meta('og:image:alt', site.pitch, siteEn.pitch),
    meta('twitter:card', 'summary_large_image'),
  ];
  const end = html.indexOf('</head>');
  if (end < 0) throw new Error('No </head> to put the card before');
  return `${html.slice(0, end)}${tags.map((tag) => `  ${tag}\n  `).join('')}${html.slice(end)}`;
}
