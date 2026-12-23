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
  name: PageName;
  locale: Locale;
  path: string;
  markdown: string;
}

/** Pages for search engines, each with its Markdown copy, the Portuguese ones first. */
export const INDEXED: readonly IndexedPage[] = LOCALES.flatMap((locale) =>
  (Object.keys(PAGES) as PageName[]).map((name) => {
    const path = PAGES[name][locale];
    return { name, locale, path, markdown: markdownOf(path) };
  }),
);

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
  const pages = INDEXED.map(({ name, locale, markdown }) => {
    const t = words[locale];
    const text = name === 'home' ? homePage(origin, t.site) : legalPage(options, t.legal, name);
    return { locale, markdown, text };
  });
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
