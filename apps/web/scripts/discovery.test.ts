import { describe, expect, it } from 'vitest';
import en from '../src/lib/i18n/site/en.ts';
import legalEn from '../src/lib/i18n/site/legal/en.ts';
import legal from '../src/lib/i18n/site/legal/pt-BR.ts';
import site from '../src/lib/i18n/site/pt-BR.ts';
import { PAGES } from '../src/lib/site/addresses.ts';
import { momentsOf, questionsOf } from '../src/lib/site/content.ts';
import { GUIDES } from '../src/lib/site/guides/addresses.ts';
import { ALL_GUIDES } from '../src/lib/site/guides/index.ts';
import { discoveryFiles, INDEXED } from './discovery.ts';

const origin = 'https://slides.example';
const now = new Date('2027-01-01T00:00:00Z');
const options = { origin, contact: 'contato@example.com', now, countsVisits: false };
const files = discoveryFiles(options);
const text = (path: string) => files.get(path) ?? '';

describe('files for crawlers', () => {
  it('lets search engines and assistants in through one group, and keeps them off the API', () => {
    const [group = ''] = text('/robots.txt').split('\n\n');
    expect(group).toMatch(/\nUser-agent: \*\nAllow: \/\nDisallow: \/api\/\nDisallow: \/ws\/$/);
    expect(text('/robots.txt').match(/User-agent/g)).toHaveLength(1);
    expect(text('/robots.txt')).toContain(`Sitemap: ${origin}/sitemap.xml`);
  });

  it('lists the public pages of both languages in the sitemap, and nothing else', () => {
    const listed = [...text('/sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g)].map(([, url]) => url);
    const portuguese = ['/', '/privacidade', '/termos', ...Object.values(GUIDES)];
    const paths = [...portuguese, '/en', '/en/privacy', '/en/terms'];
    expect(listed).toEqual(paths.map((path) => `${origin}${path}`));
  });

  it('names the translations in the sitemap, only of the pages that have them', () => {
    const entries = [...text('/sitemap.xml').matchAll(/<url>([\s\S]*?)<\/url>/g)];
    const all = Object.values(PAGES);
    for (const [, entry = ''] of entries) {
      const path = new URL(/<loc>(.*?)<\/loc>/.exec(entry)?.[1] ?? '').pathname;
      const links = [...entry.matchAll(/hreflang="([^"]+)" href="([^"]+)"/g)];
      const page = all.find((other) => Object.values<string>(other).includes(path));
      expect(
        links.map(([, language, href]) => [language, href]),
        path,
      ).toEqual(
        page
          ? [
              ['pt-BR', `${origin}${page['pt-BR']}`],
              ['en', `${origin}${page.en}`],
              ['x-default', `${origin}${page['pt-BR']}`],
            ]
          : [],
      );
      expect(entry.includes('<lastmod>'), path).toBe(!page);
    }
  });

  it('writes a short index for assistants, whose links to this site exist', () => {
    const index = text('/llms.txt');
    expect(index).toMatch(/^# SlideZap\n\n> .+\n\nBase URL: https:\/\/slides\.example\/\n/);
    expect(index.length).toBeLessThan(16_000);
    const known = [...files.keys(), '/', '/entrar'];
    const own = [...index.matchAll(/\]\(https:\/\/slides\.example(\/[^)]*)\)/g)];
    expect(own.length).toBeGreaterThan(3);
    for (const [, path = ''] of own) expect(known).toContain(path);
  });

  it.each([
    ['pt-BR', '/index.md', '/privacidade.md', site, legal],
    ['en', '/en.md', '/en/privacy.md', en, legalEn],
  ] as const)('%s: copies the words of the pages', (_, homePath, privacyPath, t, texts) => {
    const home = text(homePath);
    for (const { question, answer } of questionsOf(t)) {
      expect(home).toContain(`### ${question}\n\n${answer}\n`);
    }
    for (const { title, before, text: after } of momentsOf(t)) {
      expect(home).toContain(`### ${title}\n\n${before} ${after}\n`);
    }
    expect(home).toContain(t.zap.text);
    const privacy = text(privacyPath);
    for (const section of texts.privacy.sections) {
      expect(privacy).toContain(`## ${section.title}\n`);
      for (const part of [...(section.list ?? []), ...(section.text ?? [])]) {
        expect(privacy).toContain(part);
      }
    }
    expect(privacy).toContain('<contato@example.com>');
  });

  it('copies each guide, with whole addresses in its links', () => {
    for (const guide of ALL_GUIDES) {
      const copy = text(`${GUIDES[guide.name]}.md`);
      expect(copy).toContain(`# ${guide.heading}\n\n${guide.lead}\n`);
      for (const { title } of guide.sections) expect(copy).toContain(`\n## ${title}\n`);
      for (const { question, answer } of guide.questions) {
        expect(copy).toContain(`### ${question}\n\n${answer}\n`);
      }
      expect(copy.match(/\]\((?!https:)/g), guide.name).toBeNull();
      expect(text('/index.md')).toContain(`](${origin}${GUIDES[guide.name]})`);
    }
    expect(text('/en.md')).not.toContain('/apresentar-pdf');
  });

  it('gives each copy one title, and joins the Portuguese ones in one file', () => {
    for (const { markdown, locale } of INDEXED) {
      expect(text(markdown).match(/^# /gm), markdown).toHaveLength(1);
      expect(text('/llms-full.txt').includes(text(markdown)), markdown).toBe(locale === 'pt-BR');
      expect(text('/llms.txt'), markdown).toContain(`](${origin}${markdown})`);
    }
  });

  it('gives a security contact that has not expired and does so within a year', () => {
    const expires = /Expires: (.+)/.exec(text('/.well-known/security.txt'))?.[1] ?? '';
    expect(expires).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
    const days = (Date.parse(expires) - now.getTime()) / (24 * 60 * 60 * 1000);
    expect(days).toBeGreaterThan(300);
    expect(days).toBeLessThan(365);
  });

  it('tells in the copies too when the site counts visits', () => {
    const counted = discoveryFiles({ ...options, countsVisits: true });
    for (const [path, t] of [
      ['/privacidade.md', legal],
      ['/en/privacy.md', legalEn],
    ] as const) {
      const { section, noOtherCookies } = t.visits;
      expect(text(path)).not.toContain(section.title);
      expect(counted.get(path)).toContain(`## ${section.title}\n`);
      expect(counted.get(path)).toContain('(https://www.google.com/policies/privacy/partners/)');
      expect(counted.get(path)).not.toContain(noOtherCookies);
    }
  });

  it('counts the visits without naming the service that does it', () => {
    const counted = [...discoveryFiles({ ...options, countsVisits: true }).values()];
    for (const words of [...counted, JSON.stringify(site), JSON.stringify(en)]) {
      expect(words).not.toMatch(/google analytics/i);
    }
  });
});
