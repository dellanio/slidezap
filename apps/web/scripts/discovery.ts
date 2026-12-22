/**
 * The files that search engines, assistants and security researchers look for: `robots.txt`,
 * `sitemap.xml`, `llms.txt`, a Markdown copy of each public page and `security.txt`. They carry
 * the words of the pages, so nothing here says what a visitor would not read on the site.
 */
import en from '../src/lib/i18n/site/en.ts';
import legal, { type Document } from '../src/lib/i18n/site/legal/pt-BR.ts';
import site, { type Messages } from '../src/lib/i18n/site/pt-BR.ts';
import {
  momentsOf,
  questionsOf,
  REPOSITORY,
  speakerLines,
  stepsOf,
} from '../src/lib/site/content.ts';

export interface DiscoveryOptions {
  /** Address of the site, with no trailing slash. */
  origin: string;
  /** Where the server is; empty at Cloudflare. */
  server: string;
  /** Where the bucket of the slide images is; empty when there is none. */
  images: string;
  contact: string;
  /** When the site was built. */
  now: Date;
}

/** Pages for search engines, each with its Markdown copy. */
export const INDEXED = [
  { path: '/', markdown: '/index.md' },
  { path: '/privacidade', markdown: '/privacidade.md' },
  { path: '/termos', markdown: '/termos.md' },
] as const;

/** `security.txt` must expire within a year. */
const SECURITY_DAYS = 330;

const lines = (...parts: (string | string[])[]) => `${parts.flat().join('\n')}\n`;
const bullets = (items: string[]) => items.map((item) => `- ${item}`);

function robots(origin: string): string {
  return lines(
    '# Everyone is welcome, assistants too. Rooms, accounts and the panel say `noindex` themselves.',
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/',
    'Disallow: /ws/',
    '',
    `Sitemap: ${origin}/sitemap.xml`,
  );
}

function sitemap(origin: string): string {
  return lines(
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    INDEXED.map(({ path }) => `  <url><loc>${origin}${path}</loc></url>`),
    '</urlset>',
  );
}

function homePage(origin: string, t: Messages): string {
  return lines(
    `# ${t.headline.lead} ${t.headline.punch}`,
    '',
    t.lead,
    '',
    t.pitch,
    '',
    `## ${t.moments.title}`,
    momentsOf(t).flatMap(({ before, title, text }) => [
      '',
      `### ${title}`,
      '',
      `${before} ${text}`,
    ]),
    '',
    `## ${t.zap.title}`,
    '',
    t.zap.text,
    '',
    `## ${t.howItWorks}`,
    '',
    stepsOf(t).map((step, i) => `${i + 1}. **${step.title}.** ${step.text}`),
    '',
    t.free,
    '',
    `[${t.create}](${origin}/entrar)`,
    '',
    `## ${t.speakers.title}`,
    '',
    bullets(speakerLines(t)),
    '',
    `## ${t.questions.title}`,
    questionsOf(t).flatMap(({ question, answer }) => ['', `### ${question}`, '', answer]),
  );
}

function legalPage({ origin, contact }: DiscoveryOptions, page: Document): string {
  return lines(
    `# ${page.title}`,
    '',
    page.intro,
    '',
    `## ${legal.contactTitle}`,
    '',
    contact ? `${legal.contact} <${contact}>.` : legal.contactMissing,
    page.sections.flatMap((section) => [
      '',
      `## ${section.title}`,
      ...(section.list ? ['', ...bullets(section.list)] : []),
      ...(section.text ?? []).flatMap((paragraph) => ['', paragraph]),
    ]),
    '',
    `[${legal.report}](${origin}/denunciar)`,
  );
}

/** The index for assistants, in the format of llmstxt.org. */
function llms(origin: string, privacy: Document): string {
  const link = (name: string, url: string, note: string) => `- [${name}](${url}): ${note}`;
  return lines(
    '# SlideZap',
    '',
    `> ${site.description}`,
    '',
    `Base URL: ${origin}/`,
    '',
    site.questions.what.answer,
    '',
    '## Páginas',
    '',
    link('Página inicial', `${origin}/index.md`, 'como funciona, limites e perguntas frequentes'),
    link(privacy.title, `${origin}/privacidade.md`, privacy.description),
    link(legal.terms.title, `${origin}/termos.md`, legal.terms.description),
    '',
    '## Usar',
    '',
    link(site.create, `${origin}/entrar`, 'conta de quem apresenta, com e-mail confirmado'),
    link(site.codeSubmit, `${origin}/`, 'a plateia digita o código de 4 caracteres, sem conta'),
    '',
    '## English',
    '',
    en.description,
    '',
    link('Source and documentation', `${REPOSITORY}#readme`, en.questions.what.answer),
    '',
    '## Recursos externos',
    '',
    link('Código no GitHub', REPOSITORY, 'licença MIT, em TypeScript'),
    link(
      'Como publicar o seu',
      `${REPOSITORY}/blob/main/docs/SELF-HOSTING.md`,
      'em um servidor próprio, com Docker',
    ),
  );
}

function security(origin: string, now: Date): string {
  const expires = new Date(now.getTime() + SECURITY_DAYS * 24 * 60 * 60 * 1000);
  return lines(
    `Contact: ${REPOSITORY}/security/advisories/new`,
    `Expires: ${expires.toISOString().replace(/\.\d+Z$/, 'Z')}`,
    'Preferred-Languages: pt, en',
    `Canonical: ${origin}/.well-known/security.txt`,
    `Policy: ${REPOSITORY}/blob/main/SECURITY.md`,
  );
}

/** Contents by path. */
export function discoveryFiles(options: DiscoveryOptions): Map<string, string> {
  const { origin, server, images, now } = options;
  const privacy = legal.privacy({ server, images });
  const pages = [
    ['/index.md', homePage(origin, site)],
    ['/privacidade.md', legalPage(options, privacy)],
    ['/termos.md', legalPage(options, legal.terms)],
  ] as const;
  return new Map([
    ['/robots.txt', robots(origin)],
    ['/sitemap.xml', sitemap(origin)],
    ['/llms.txt', llms(origin, privacy)],
    ['/llms-full.txt', pages.map(([, text]) => text).join('\n---\n\n')],
    ...pages,
    ['/.well-known/security.txt', security(origin, now)],
  ]);
}
