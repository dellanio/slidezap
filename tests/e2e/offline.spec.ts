/*
 * The big screen when the venue loses its internet: the slides stay, the page reloads, and the
 * room follows the wall once the connection is back.
 */
import { readFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { closeImageBrowser } from './support/images.ts';
import { cuttableNetwork, Plateia, Remoto, Telao } from './support/pages.ts';
import { openTestRoom, SLIDE_TITLES } from './support/room.ts';

const READY = 'Pronto para ficar sem internet';

test.afterAll(closeImageBrowser);

/** The words leave after a while and come back with the pointer. */
async function expectReady(page: Page): Promise<void> {
  let x = 0;
  await expect(async () => {
    await page.mouse.move(100 + (x++ % 2) * 10, 100);
    await expect(page.getByText(READY)).toBeVisible({ timeout: 500 });
  }).toPass();
}

/** Names only: opening a cache the page has just erased would bring it back, empty. */
const stageCacheNames = (page: Page) =>
  page.evaluate(async () =>
    (await caches.keys()).filter((name) => name.startsWith('slidezap-stage-')),
  );

/** How many slides each cache holds. */
const stageCaches = (page: Page) =>
  page.evaluate(async () => {
    const names = (await caches.keys()).filter((name) => name.startsWith('slidezap-stage-'));
    const sizes = names.map(async (name) => (await (await caches.open(name)).keys()).length);
    return Promise.all(sizes);
  });

test('[S3] screen without network: keyboard moves on, a reload still works, and it syncs back', async ({
  browser,
  request,
}) => {
  const room = await openTestRoom(request, { slideTitles: SLIDE_TITLES.slice(0, 8) });
  const telao = await Telao.open(browser);
  const network = await cuttableNetwork(telao);
  await telao.pair(room);
  const remoto = await Remoto.open(browser);
  await remoto.scan(room);
  const plateia = await Plateia.open(browser);
  await plateia.enter(room);
  const keyboard = telao.page.keyboard;
  const onTheWall = async (n: number) => {
    await telao.expectSlide(n, room);
    await telao.expectSlideImage(n, room.titleOf(n));
  };

  await expectReady(telao.page);
  expect(await stageCaches(telao.page)).toEqual([room.total]);

  await network.cut();
  // Only what this computer stored can answer from here on: the HTTP cache is emptied too.
  const devtools = await telao.context.newCDPSession(telao.page);
  await devtools.send('Network.clearBrowserCache');
  const [worker] = telao.context.serviceWorkers();
  expect(
    await worker?.evaluate(() =>
      fetch('/api/config').then(
        () => 'reached',
        () => 'cut',
      ),
    ),
  ).toBe('cut');
  await expect(telao.page.getByText('Reconectando')).toBeVisible();

  await keyboard.press('ArrowRight');
  await onTheWall(2);
  await keyboard.press('ArrowRight');
  await onTheWall(3);

  const images: boolean[] = [];
  telao.page.on('response', (response) => {
    if (response.url().includes('/img/')) images.push(response.fromServiceWorker());
  });
  const reloaded = await telao.page.reload();
  expect(reloaded?.fromServiceWorker()).toBe(true);
  await onTheWall(3);
  await expect(telao.page.getByText('Reconectando')).toBeVisible();
  await expectReady(telao.page);

  await keyboard.press('ArrowRight');
  await onTheWall(4);
  // Far jumps too: the last slide was never next to the ones shown.
  await keyboard.press('End');
  await onTheWall(8);
  await keyboard.press('ArrowLeft');
  await onTheWall(7);
  expect(images.length).toBeGreaterThan(0);
  expect(images).not.toContain(false);
  // The room could not hear any of it.
  await plateia.expectSlide(1, room);
  await remoto.expectSlide(1, room);

  await network.restore();
  await expect(telao.page.getByText('Reconectando')).toHaveCount(0, { timeout: 20_000 });
  await remoto.expectSlide(7, room);
  await plateia.expectSlide(7, room);
  await onTheWall(7);
  await remoto.next();
  await onTheWall(8);

  // Once the room is over, this computer keeps nothing of it.
  await remoto.end();
  await expect(telao.page.getByRole('heading', { name: 'Obrigado por acompanhar' })).toBeVisible();
  await expect.poll(() => stageCacheNames(telao.page)).toEqual([]);
  await expect
    .poll(() =>
      telao.page.evaluate(async () => (await (await caches.open('slidezap-screen')).keys()).length),
    )
    .toBe(0);

  expect([...telao.errors, ...remoto.errors, ...plateia.errors]).toEqual([]);
  await Promise.all([telao.close(), remoto.close(), plateia.close()]);
});

const TYPES: Record<string, string> = {
  '.css': 'text/css',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

/** The built site, able to pose as a newer build: same files, new page and new worker. */
async function siteWithBuilds(): Promise<{ server: Server; url: string; release(): void }> {
  const root = new URL('../../apps/web/build/', import.meta.url);
  let released = false;
  const server = createServer((request, response) => {
    void (async () => {
      const { pathname } = new URL(request.url ?? '/', 'http://site');
      const file =
        pathname.startsWith('/screen/') || pathname === '/screen' ? '/200.html' : pathname;
      let body: Buffer | string = await readFile(new URL(`.${file}`, root));
      if (released && file === '/200.html') {
        body = String(body).replace('<head>', '<head><meta name="release" content="next">');
      }
      if (released && file === '/screen-sw.js') {
        body = String(body).replace(/\b[0-9a-f]{16}\b/, 'f'.repeat(16));
      }
      response.writeHead(200, {
        'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
        'cache-control': 'no-cache',
      });
      response.end(body);
    })().catch(() => response.writeHead(404).end());
  });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const { port } = server.address() as AddressInfo;
  return { server, url: `http://localhost:${port}`, release: () => (released = true) };
}

test('a later visit gets the new build, with and then without network', async ({ browser }) => {
  const site = await siteWithBuilds();
  const context = await browser.newContext();
  const page = await context.newPage();
  const release = page.locator('meta[name="release"]');
  const shells = () =>
    page.evaluate(async () =>
      (await caches.keys()).filter((name) => name.startsWith('slidezap-shell-')),
    );
  const controlled = () => page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const form = page.getByLabel('PIN do telão');

  await page.goto(`${site.url}/screen`);
  await controlled();
  await expect.poll(async () => (await shells()).length).toBe(1);
  const [first] = await shells();

  site.release();
  await page.goto(`${site.url}/screen`);
  // The page comes from the network while the old worker is still the one in charge.
  await expect(release).toHaveCount(1);
  await page.evaluate(() => Object.assign(window, { notReloaded: true }));
  const next = `slidezap-shell-${'f'.repeat(16)}`;
  await expect.poll(shells).toEqual([first, next]);
  // The cache appears as the install starts; wait for the new worker to be in charge.
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const registration = await navigator.serviceWorker.getRegistration();
        return !registration?.installing && !registration?.waiting && registration?.active?.state;
      }),
    )
    .toBe('activated');
  await expect.poll(() => page.evaluate(() => 'notReloaded' in window)).toBe(true);

  await context.setOffline(true);
  const offline = await page.reload();
  expect(offline?.fromServiceWorker()).toBe(true);
  await expect(release).toHaveCount(1);
  await expect(form).toBeVisible();

  await context.close();
  site.server.close();
});
