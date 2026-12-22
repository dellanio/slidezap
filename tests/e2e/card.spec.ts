/* What apps like WhatsApp show for the link of a room. They read the page and run no script. */
import { expect, test, type APIRequestContext } from '@playwright/test';
import { apiJson } from './support/account.ts';
import { openTestRoom } from './support/room.ts';

const GENERAL = {
  pt: {
    'og:title': 'Palestra · SlideZap',
    'og:description': 'Acompanhe a palestra pelo celular, sem criar conta.',
    'og:locale': 'pt_BR',
  },
  en: {
    'og:title': 'Talk · SlideZap',
    'og:description': 'Follow the talk on your phone, no account needed.',
    'og:locale': 'en_US',
  },
};

async function read(request: APIRequestContext, path: string, language: string) {
  const response = await request.get(path, {
    headers: { 'user-agent': 'WhatsApp/2.26.50 A', 'accept-language': language },
  });
  expect(response.status(), path).toBe(200);
  const html = await response.text();
  const tags = Object.fromEntries(
    [...html.matchAll(/<meta property="(og:[a-z:_]+)" content="([^"]*)"/g)].map(
      ([, name = '', content = '']) => [name, content],
    ),
  );
  return { html, tags };
}

test('the link of an open room shows the title of the talk, in both languages', async ({
  request,
}) => {
  const room = await openTestRoom(request, { title: 'Cidades que respiram' });
  for (const [language, general] of [
    ['pt-BR,pt;q=0.9', GENERAL.pt],
    ['en-US,en;q=0.9', GENERAL.en],
  ] as const) {
    const { html, tags } = await read(request, `/j/${room.code}`, language);
    expect(tags, language).toMatchObject({
      ...general,
      'og:title': 'Cidades que respiram',
      'og:url': room.audienceUrl,
      'og:site_name': 'SlideZap',
    });
    // Nothing else of the talk: no slide, no name of who presents.
    for (const private_ of ['/img/', 'Marina Exemplo', room.titleOf(2)]) {
      expect(html, language).not.toContain(private_);
    }

    // The image is the one of the site, in a format and weight that every app takes.
    const image = await request.get(new URL(tags['og:image'] ?? '').pathname);
    expect(image.headers()['content-type']).toBe('image/png');
    expect((await image.body()).length).toBeLessThan(300 * 1024);
  }
});

test('a room that ended looks like one that never existed', async ({ request }) => {
  const room = await openTestRoom(request, { title: 'Palestra encerrada' });
  await apiJson(request, room.owner, 'POST', `/api/rooms/${room.id}/end`);
  for (const [language, general] of [
    ['pt-BR', GENERAL.pt],
    ['en', GENERAL.en],
  ] as const) {
    const ended = await read(request, `/j/${room.code}`, language);
    const unknown = await read(request, '/j/ZZZZ', language);
    expect(ended.html, language).toBe(unknown.html);
    expect(ended.tags, language).toMatchObject(general);
    expect(ended.tags['og:url'], language).toBeUndefined();
  }
});

test('a title written as markup stays a title, and the page opens under its policy @webkit', async ({
  page,
  request,
}) => {
  const title = `"><script>window.broken = 1</script> R&D`;
  const room = await openTestRoom(request, { title });
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });

  const response = await page.goto(`/j/${room.code}`);
  const headers = response?.headers() ?? {};
  expect(headers['content-security-policy']).toMatch(/default-src 'self'; script-src 'self';/);
  expect(headers['x-robots-tag']).toBe('noindex');
  expect(headers['referrer-policy']).toBe('no-referrer');

  await expect(page).toHaveTitle(`${title} · SlideZap`);
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', title);
  expect(await page.evaluate(() => 'broken' in window)).toBe(false);

  // Again from the cache of the browser, now with the talk over.
  await apiJson(request, room.owner, 'POST', `/api/rooms/${room.id}/end`);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Links da palestra' })).toBeVisible();
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute(
    'content',
    GENERAL.pt['og:title'],
  );
  expect(problems).toEqual([]);
});
