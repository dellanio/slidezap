import { describe, expect, it } from 'vitest';
import legal from '../src/lib/i18n/site/legal/pt-BR.ts';
import site from '../src/lib/i18n/site/pt-BR.ts';
import { momentsOf, questionsOf } from '../src/lib/site/content.ts';
import { discoveryFiles, INDEXED } from './discovery.ts';

const origin = 'https://slides.example';
const now = new Date('2027-01-01T00:00:00Z');
const files = discoveryFiles({
  origin,
  server: '',
  proxied: false,
  contact: 'contato@example.com',
  now,
});
const text = (path: string) => files.get(path) ?? '';

describe('files for crawlers', () => {
  it('lets search engines and assistants in through one group, and keeps them off the API', () => {
    const [group = ''] = text('/robots.txt').split('\n\n');
    expect(group).toMatch(/\nUser-agent: \*\nAllow: \/\nDisallow: \/api\/\nDisallow: \/ws\/$/);
    expect(text('/robots.txt').match(/User-agent/g)).toHaveLength(1);
    expect(text('/robots.txt')).toContain(`Sitemap: ${origin}/sitemap.xml`);
  });

  it('lists the public pages in the sitemap, and nothing else', () => {
    const listed = [...text('/sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g)].map(([, url]) => url);
    expect(listed).toEqual(INDEXED.map(({ path }) => `${origin}${path}`));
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

  it('copies the words of the pages, with one title each', () => {
    const home = text('/index.md');
    for (const { question, answer } of questionsOf(site)) {
      expect(home).toContain(`### ${question}\n\n${answer}\n`);
    }
    for (const { title, before, text: after } of momentsOf(site)) {
      expect(home).toContain(`### ${title}\n\n${before} ${after}\n`);
    }
    expect(home).toContain(site.zap.text);
    const privacy = text('/privacidade.md');
    for (const section of legal.privacy({ server: '', proxied: false }).sections) {
      expect(privacy).toContain(`## ${section.title}\n`);
      for (const part of [...(section.list ?? []), ...(section.text ?? [])]) {
        expect(privacy).toContain(part);
      }
    }
    expect(privacy).toContain('<contato@example.com>');
    for (const { markdown } of INDEXED) {
      expect(text(markdown).match(/^# /gm), markdown).toHaveLength(1);
      expect(text('/llms-full.txt')).toContain(text(markdown));
    }
  });

  it('names the server when the site is not at Cloudflare', () => {
    const own = (proxied: boolean) =>
      discoveryFiles({ origin, server: 'Exemplo, no Brasil', proxied, contact: '', now }).get(
        '/privacidade.md',
      );
    expect(own(false)).toContain('No servidor do site, em Exemplo, no Brasil');
    expect(own(false)).not.toContain('Cloudflare');
    expect(own(true)).toContain('No servidor do site, em Exemplo, no Brasil');
    expect(own(true)).toContain('A rede da Cloudflare fica entre');
  });

  it('gives a security contact that has not expired and does so within a year', () => {
    const expires = /Expires: (.+)/.exec(text('/.well-known/security.txt'))?.[1] ?? '';
    expect(expires).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
    const days = (Date.parse(expires) - now.getTime()) / (24 * 60 * 60 * 1000);
    expect(days).toBeGreaterThan(300);
    expect(days).toBeLessThan(365);
  });
});
