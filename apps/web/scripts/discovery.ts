/**
 * The files that search engines, assistants and security researchers look for: `robots.txt`,
 * `sitemap.xml`, `llms.txt`, a Markdown copy of each public page and `security.txt`. They carry
 * the words of the pages, so nothing here says what a visitor would not read on the site.
 */
import { LOCALES, type Locale } from '../src/lib/i18n/detect.ts';
import en from '../src/lib/i18n/site/en.ts';
import legalEn from '../src/lib/i18n/site/legal/en.ts';
import legal, { type Messages as Legal } from '../src/lib/i18n/site/legal/pt-BR.ts';
import site, { type Messages } from '../src/lib/i18n/site/pt-BR.ts';
import { markdownOf, PAGES, type PageName } from '../src/lib/site/addresses.ts';
import {
  momentsOf,
  questionsOf,
  REPOSITORY,
  speakerLines,
  stepsOf,
} from '../src/lib/site/content.ts';
import { privacyOf } from '../src/lib/site/privacy.ts';
import {
  CREATE,
  dayOf,
  pathOf,
  pieces,
  type Block,
  type Guide,
} from '../src/lib/site/guides/guide.ts';
import { ALL_GUIDES } from '../src/lib/site/guides/index.ts';
import { GUIDE_LINKS, GUIDES_TITLE } from '../src/lib/site/guides/links.ts';

export interface DiscoveryOptions {
  /** Address of the site, with no trailing slash. */
  origin: string;
  contact: string;
  /** Whether the site counts visits, which the privacy policy tells. */
  countsVisits: boolean;
  /** When the site was built. */
  now: Date;
}

interface IndexedPage {
  /** Which of the pages in two languages, or the guide itself. */
  source: PageName | Guide;
  locale: Locale;
  path: string;
  markdown: string;
}

const indexed = (source: PageName | Guide, locale: Locale, path: string): IndexedPage => ({
  source,
  locale,
  path,
  markdown: markdownOf(path),
});

/** Pages for search engines, each with its Markdown copy, the Portuguese ones first. */
export const INDEXED: readonly IndexedPage[] = LOCALES.flatMap((locale) => [
  ...(Object.keys(PAGES) as PageName[]).map((name) => indexed(name, locale, PAGES[name][locale])),
  ...(locale === 'pt-BR' ? ALL_GUIDES.map((guide) => indexed(guide, locale, pathOf(guide))) : []),
]);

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
  const alternate = (language: string, path: string) =>
    `    <xhtml:link rel="alternate" hreflang="${language}" href="${origin}${path}"/>`;
  return lines(
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    INDEXED.flatMap(({ source, path }) => [
      '  <url>',
      `    <loc>${origin}${path}</loc>`,
      ...(typeof source === 'string'
        ? [
            ...LOCALES.map((language) => alternate(language, PAGES[source][language])),
            alternate('x-default', PAGES[source]['pt-BR']),
          ]
        : [`    <lastmod>${source.updated}</lastmod>`]),
      '  </url>',
    ]),
    '</urlset>',
  );
}

function homePage(origin: string, t: Messages, locale: Locale): string {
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
    ...(locale === 'pt-BR'
      ? [
          '',
          `## ${GUIDES_TITLE}`,
          '',
          ...GUIDE_LINKS.map((link) => `- [${link.name}](${origin}${link.path}): ${link.teaser}`),
        ]
      : []),
    '',
    `## ${t.questions.title}`,
    questionsOf(t).flatMap(({ question, answer }) => ['', `### ${question}`, '', answer]),
  );
}

function guidePage(origin: string, guide: Guide): string {
  /** The links of the page, with the whole address. */
  const text = (source: string) =>
    pieces(source)
      .map((piece) =>
        piece.href ? `[${piece.text}](${new URL(piece.href, `${origin}/`).href})` : piece.text,
      )
      .join('');
  const row = (cells: string[]) => `| ${cells.map(text).join(' | ')} |`;
  const block = (part: Block): string[] => {
    if (typeof part === 'string') return [text(part)];
    if ('list' in part) return bullets(part.list.map(text));
    if ('steps' in part) return part.steps.map((step, i) => `${i + 1}. ${text(step)}`);
    if ('table' in part) {
      const head = ['', ...part.table.columns];
      return [row(head), row(head.map(() => '---')), ...part.table.rows.map(row)];
    }
    return [`![${part.alt}](${origin}/images/${part.file})`];
  };
  return lines(
    `# ${guide.heading}`,
    '',
    guide.lead,
    guide.sections.flatMap((section) => [
      '',
      `## ${section.title}`,
      ...section.blocks.flatMap((part) => ['', ...block(part)]),
    ]),
    '',
    `## ${site.questions.title}`,
    guide.questions.flatMap(({ question, answer }) => ['', `### ${question}`, '', answer]),
    '',
    `Atualizado em ${dayOf(guide.updated)}.`,
    '',
    `[${CREATE}](${origin}/entrar)`,
  );
}

function legalPage(
  { origin, contact, countsVisits }: DiscoveryOptions,
  t: Legal,
  name: 'privacy' | 'terms',
): string {
  const page = name === 'privacy' ? privacyOf(t, countsVisits) : t.terms;
  return lines(
    `# ${page.title}`,
    '',
    page.intro,
    '',
    `## ${t.contactTitle}`,
    '',
    contact ? `${t.contact} <${contact}>.` : t.contactMissing,
    page.sections.flatMap((section) => [
      '',
      `## ${section.title}`,
      ...(section.list ? ['', ...bullets(section.list)] : []),
      ...(section.text ?? []).flatMap((paragraph) => ['', paragraph]),
      ...(section.link ? ['', `[${section.link.text}](${section.link.href})`] : []),
    ]),
    '',
    `[${t.report}](${origin}/denunciar)`,
  );
}

/** The index for assistants, in the format of llmstxt.org. */
function llms(origin: string): string {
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
    link(legal.privacy.title, `${origin}/privacidade.md`, legal.privacy.description),
    link(legal.terms.title, `${origin}/termos.md`, legal.terms.description),
    '',
    `## ${GUIDES_TITLE}`,
    '',
    ALL_GUIDES.map((guide) =>
      link(guide.title, `${origin}${markdownOf(pathOf(guide))}`, guide.description),
    ),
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
    link('Home page', `${origin}/en.md`, 'how it works, limits and common questions'),
    link(legalEn.privacy.title, `${origin}/en/privacy.md`, legalEn.privacy.description),
    link(legalEn.terms.title, `${origin}/en/terms.md`, legalEn.terms.description),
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
  const { origin, now } = options;
  const words = { 'pt-BR': { site, legal }, en: { site: en, legal: legalEn } };
  const textOf = ({ source, locale }: IndexedPage) => {
    if (typeof source === 'object') return guidePage(origin, source);
    const t = words[locale];
    if (source === 'home') return homePage(origin, t.site, locale);
    return legalPage(options, t.legal, source);
  };
  const pages = INDEXED.map((page) => ({ ...page, text: textOf(page) }));
  const portuguese = pages.filter(({ locale }) => locale === 'pt-BR');
  return new Map([
    ['/robots.txt', robots(origin)],
    ['/sitemap.xml', sitemap(origin)],
    ['/llms.txt', llms(origin)],
    ['/llms-full.txt', portuguese.map(({ text }) => text).join('\n---\n\n')],
    ...pages.map(({ markdown, text }) => [markdown, text] as const),
    ['/.well-known/security.txt', security(origin, now)],
  ]);
}
