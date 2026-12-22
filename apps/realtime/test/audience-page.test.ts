import { env } from 'cloudflare:workers';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../src/env.js';
import { call } from './helpers.js';
import { freshIp, makeDeck, openTestRoom, value } from './room-helpers.js';

afterEach(() => {
  vi.restoreAllMocks();
});

const POLICY = "default-src 'self'; frame-ancestors 'none'";
const PAGE = `<!doctype html><html lang="pt-BR"><head><title>Palestra</title>
<meta property="og:title" content="Palestra" data-en="Talk" />
<meta property="og:description" content="Pelo celular &amp; sem conta" data-en="On your phone &amp; no account" />
<meta property="og:image" content="https://slides.example/og.png" />
</head><body><div id="app"></div></body></html>`;

/** The site as the asset layer serves it, with the headers of its `_headers` file. */
function withSite(answer?: (request: Request) => Response | null): Env {
  const fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    return (
      answer?.(request) ??
      new Response(request.method === 'HEAD' ? null : PAGE, {
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'public, max-age=0, must-revalidate',
          'Content-Security-Policy': POLICY,
          'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
          'Referrer-Policy': 'no-referrer',
          'X-Robots-Tag': 'noindex',
          ETag: '"page"',
        },
      })
    );
  };
  return { ...env, ASSETS: { fetch } as unknown as Fetcher };
}

const site = withSite();
const open = (path: string, headers: Record<string, string> = {}, from = site) =>
  call(path, { headers: { 'CF-Connecting-IP': freshIp(), ...headers } }, from);

/** The tags as an app that reads the page gets them, with the entities decoded. */
async function card(response: Response): Promise<Record<string, string>> {
  const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" };
  const tags: Record<string, string> = {};
  const text = await response.text();
  for (const [, name = '', content = ''] of text.matchAll(
    /<meta property="(og:[a-z:]+)" content="([^"]*)"/g,
  )) {
    tags[name] = content.replace(
      /&(amp|lt|gt|quot|#39);/g,
      (_, key: string) => entities[key] ?? '',
    );
  }
  return tags;
}

const GENERIC = {
  'og:title': 'Palestra',
  'og:description': 'Pelo celular & sem conta',
  'og:image': 'https://slides.example/og.png',
};

const titled = (title: string) => openTestRoom({ ...makeDeck(), title });

describe('GET /j/:code', () => {
  it('puts the title and the address of an open room on the card', async () => {
    const room = await titled('Cidades que respiram');
    const response = await open(`/j/${room.code}`);
    expect(response.status).toBe(200);
    expect(await card(response)).toEqual({
      ...GENERIC,
      'og:title': 'Cidades que respiram',
      'og:url': `${env.APP_ORIGIN}/j/${room.code}`,
    });
  });

  it('finds the room of a code in lower case or with a slash after it', async () => {
    const room = await titled('Cidades');
    for (const path of [`/j/${room.code.toLowerCase()}`, `/j/${room.code}/`]) {
      expect(await card(await open(path)), path).toMatchObject({
        'og:title': 'Cidades',
        'og:url': `${env.APP_ORIGIN}/j/${room.code}`,
      });
    }
  });

  it.each([
    `"><script>alert(1)</script>`,
    `R&D, "aspas" e 'apóstrofos'`,
    'Como escrever &amp; e &quot; em HTML',
    '</head><img src=x onerror=alert(1)>',
  ])('shows the title %s as it was typed, never as markup', async (title) => {
    const room = await titled(title);
    const response = await open(`/j/${room.code}`);
    const text = await response.clone().text();
    expect((await card(response))['og:title']).toBe(title);
    expect(text).not.toContain('<script');
    expect(text).not.toContain('<img');
    expect(text.match(/<\/head>/g)).toHaveLength(1);
  });

  it('shows nothing of the talk besides its title', async () => {
    const room = await titled('Cidades');
    const text = await (await open(`/j/${room.code}`)).text();
    for (const secret of ['Ada', 'SECRET-NOTE', 'Title of slide', 'deck-1', 'example.com/1']) {
      expect(text).not.toContain(secret);
    }
  });

  it('answers the same page for a room that ended, was deleted or never existed', async () => {
    const ended = await titled('Encerrada');
    value(await ended.stub.end(ended.roomId));
    const deleted = await titled('Apagada');
    value(await deleted.stub.destroy(deleted.roomId));

    const pages = [];
    for (const code of [ended.code, deleted.code, 'ZZZZ', 'K0QM', 'demasiado', '']) {
      const response = await open(`/j/${code}`);
      expect(response.status, code).toBe(200);
      pages.push(await response.text());
    }
    expect(new Set(pages).size).toBe(1);
    expect(await card(new Response(pages[0]))).toEqual(GENERIC);
  });

  it.each([
    ['pt-BR,pt;q=0.9,en;q=0.8', 'Palestra'],
    ['en-US,en;q=0.9,pt;q=0.8', 'Talk'],
    ['fr,pt;q=0.5', 'Palestra'],
    ['fr', 'Talk'],
    ['*', 'Palestra'],
    ['', 'Palestra'],
  ])('answers the language %s with %s', async (language, title) => {
    const response = await open('/j/ZZZZ', { 'Accept-Language': language });
    const text = await response.clone().text();
    expect(response.headers.get('vary')).toContain('Accept-Language');
    expect(await card(response)).toMatchObject({
      'og:title': title,
      'og:description':
        title === 'Talk' ? 'On your phone & no account' : 'Pelo celular & sem conta',
    });
    expect(text).not.toContain('data-en');
  });

  it('keeps the title of the talk in either language', async () => {
    const room = await titled('Cidades');
    const response = await open(`/j/${room.code}`, { 'Accept-Language': 'en' });
    expect(await card(response)).toMatchObject({
      'og:title': 'Cidades',
      'og:description': 'On your phone & no account',
    });
  });

  it('keeps the headers of the site, and drops the tag of a page that now varies', async () => {
    const room = await titled('Cidades');
    for (const code of [room.code, 'ZZZZ']) {
      const { headers } = await open(`/j/${code}`);
      expect(headers.get('content-security-policy')).toBe(POLICY);
      expect(headers.get('strict-transport-security')).toBe('max-age=63072000; includeSubDomains');
      expect(headers.get('referrer-policy')).toBe('no-referrer');
      expect(headers.get('x-robots-tag')).toBe('noindex');
      expect(headers.get('cache-control')).toBe('public, max-age=0, must-revalidate');
      expect(headers.get('etag')).toBeNull();
    }
  });

  it('opens with the general card when the room takes too long or fails', async () => {
    const room = await titled('Cidades');
    const rooms = (cardTitle: () => Promise<string>) =>
      ({ ...site, ROOM: { idFromName: () => '', get: () => ({ cardTitle }) } }) as unknown as Env;

    const started = Date.now();
    const slow = await open(
      `/j/${room.code}`,
      {},
      rooms(() => new Promise(() => {})),
    );
    expect(await card(slow)).toEqual(GENERIC);
    expect(Date.now() - started).toBeLessThan(2000);

    const broken = await open(
      `/j/${room.code}`,
      {},
      rooms(() => Promise.reject(new Error('no'))),
    );
    expect(broken.status).toBe(200);
    expect(await card(broken)).toEqual(GENERIC);
  });

  it('hands over what is not a page as the site answered it', async () => {
    const unchanged = withSite(() => new Response(null, { status: 304, headers: { ETag: '"p"' } }));
    const response = await open('/j/ZZZZ', { 'If-None-Match': '"p"' }, unchanged);
    expect(response.status).toBe(304);
    expect(response.headers.get('etag')).toBe('"p"');
  });

  it('answers HEAD without a body', async () => {
    const response = await call('/j/ZZZZ', { method: 'HEAD' }, site);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-security-policy')).toBe(POLICY);
    expect(await response.text()).toBe('');
  });

  it('spends no guess of an address: the page itself asks for the room next', async () => {
    const ip = freshIp();
    for (let i = 0; i < 25; i += 1) await open('/j/ZZZZ', { 'CF-Connecting-IP': ip });
    const state = await call('/api/j/ZZZZ/state', { headers: { 'CF-Connecting-IP': ip } });
    expect(state.status).toBe(404);
  });

  it('writes neither the code nor the title in the log', async () => {
    const room = await titled('TITULO-SECRETO');
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    await open(`/j/${room.code}`);
    const lines = JSON.stringify(log.mock.calls);
    expect(lines).toContain('/j/*');
    expect(lines).not.toContain(room.code);
    expect(lines).not.toContain('TITULO-SECRETO');
  });
});
