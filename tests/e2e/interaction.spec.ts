/*
 * What the audience and the presenter do with their phones beyond following along: enlarging
 * the slide, looking back, taking the links, the pointer, the timer and the notes.
 */
import { randomUUID } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { closeImageBrowser, slideArt } from './support/images.ts';
import { Plateia, Remoto, Screen, Telao } from './support/pages.ts';
import { LINKS, openTestRoom, SLIDE_TITLES, type TestRoom } from './support/room.ts';

test.afterAll(closeImageBrowser);

type Theme = 'ultravioleta' | 'escura';

/** Like `openTestRoom`, for a talk with a theme of its own. */
async function openThemedRoom(request: APIRequestContext, theme: Theme): Promise<TestRoom> {
  const titles = SLIDE_TITLES.slice(0, 4);
  const slides = await slideArt(titles);
  const response = await request.post('/api/dev/rooms', {
    data: {
      deck: {
        deckId: `deck-${randomUUID()}`,
        title: 'Cidades que respiram',
        author: 'Marina Exemplo',
        plannedMinutes: 20,
        theme,
        reactions: ['clap', 'heart', 'idea'],
        slides: slides.map(({ n, title, w, h, images }) => {
          const [small, large] = images;
          return { n, title, w, h, h1280: small?.hash, h1920: large?.hash };
        }),
        links: LINKS,
        notes: { '1': 'Agradecer a quem organizou.', '3': 'Contar o caso da praça.' },
      },
      images: slides.flatMap(({ n, images }) => images.map((image) => ({ n, ...image }))),
    },
  });
  expect(response.status(), await response.text()).toBe(201);
  const created = (await response.json()) as Pick<
    TestRoom,
    'code' | 'audienceUrl' | 'screenPin' | 'remoteUrl'
  >;
  return {
    ...created,
    title: 'Cidades que respiram',
    total: titles.length,
    links: LINKS,
    titleOf: (n) => titles[n - 1] ?? '',
  };
}

type Frame = Record<string, unknown>;

/** Every text frame the page gets over its WebSocket. Call before it opens one. */
function received(screen: Screen): Frame[] {
  const frames: Frame[] = [];
  screen.page.on('websocket', (socket) => {
    socket.on('framereceived', ({ payload }) => {
      if (typeof payload === 'string') frames.push(JSON.parse(payload) as Frame);
    });
  });
  return frames;
}

function sent(screen: Screen): Frame[] {
  const frames: Frame[] = [];
  screen.page.on('websocket', (socket) => {
    socket.on('framesent', ({ payload }) => {
      if (typeof payload === 'string') frames.push(JSON.parse(payload) as Frame);
    });
  });
  return frames;
}

function expectNoPageErrors(...screens: Screen[]): void {
  expect(screens.flatMap((screen) => screen.errors)).toEqual([]);
}

async function join(
  browser: Parameters<typeof Remoto.open>[0],
  room: TestRoom,
): Promise<{ remoto: Remoto; plateia: Plateia }> {
  const remoto = await Remoto.open(browser);
  await remoto.scan(room);
  const plateia = await Plateia.open(browser);
  await plateia.enter(room);
  return { remoto, plateia };
}

const zoomButton = (page: Page) => page.getByRole('button', { name: 'Toque para ampliar' });
const zoomDialog = (page: Page) => page.getByRole('dialog', { name: /^Slide ampliado/ });
const pause = (page: Page) => page.getByRole('button', { name: 'Pausar', exact: true });
const paused = (page: Page) => page.getByRole('button', { name: 'Pausado' });

async function doubleTap(page: Page, target: Locator): Promise<void> {
  const box = await target.boundingBox();
  if (!box) throw new Error('nothing to tap');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

/** Two real fingers, which only the DevTools protocol of Chromium can put on the glass. */
async function spread(page: Page, target: Locator): Promise<void> {
  const box = await target.boundingBox();
  if (!box) throw new Error('nothing to pinch');
  const session = await page.context().newCDPSession(page);
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  const fingers = (gap: number) => [
    { x: x - gap, y, id: 1 },
    { x: x + gap, y, id: 2 },
  ];
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(40) });
  for (let gap = 50; gap <= 120; gap += 10) {
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: fingers(gap),
    });
  }
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await session.detach();
}

test('the slide is enlarged by touch and does not change under the finger', async ({
  browser,
  request,
}) => {
  const room = await openTestRoom(request);
  const { remoto, plateia } = await join(browser, room);
  const page = plateia.page;
  await plateia.expectSlideImage(1, room.titleOf(1));

  await zoomButton(page).click();
  const dialog = zoomDialog(page);
  await expect(dialog).toBeVisible();
  const picture = dialog.getByRole('img', { name: `Slide 1: ${room.titleOf(1)}` });
  // The large image, not the one of the page.
  await expect
    .poll(() => picture.evaluate((node) => (node as HTMLImageElement).naturalWidth))
    .toBe(1920);
  await expect(picture).toHaveAttribute('data-scale', '1.00');

  await doubleTap(page, picture);
  await expect(picture).toHaveAttribute('data-scale', '2.50');
  await doubleTap(page, picture);
  await expect(picture).toHaveAttribute('data-scale', '1.00');
  await spread(page, picture);
  await expect
    .poll(async () => Number(await picture.getAttribute('data-scale')))
    .toBeGreaterThan(2);

  // Focus cannot leave the dialog.
  for (let i = 0; i < 4; i += 1) {
    await page.keyboard.press('Tab');
    expect(await dialog.evaluate((node) => node.contains(document.activeElement))).toBe(true);
  }

  // The presenter moves on: the picture stays, with an offer to follow.
  await remoto.next();
  await expect(dialog.getByText('Há um slide novo')).toBeVisible();
  await expect(picture).toBeVisible();
  await dialog.getByRole('button', { name: 'Ir para o slide 2' }).click();
  await expect(dialog.getByRole('img', { name: `Slide 2: ${room.titleOf(2)}` })).toBeVisible();
  await expect(dialog.getByText('Há um slide novo')).toHaveCount(0);

  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(zoomButton(page)).toBeFocused();

  // A touch on the picture itself opens it too, and focus returns to the button.
  await page.mouse.click(195, 140);
  await zoomDialog(page).getByRole('button', { name: 'Fechar' }).click();
  await expect(zoomDialog(page)).toHaveCount(0);
  await expect(zoomButton(page)).toBeFocused();

  // A vote that opens reaches someone who is looking closely.
  await zoomButton(page).click();
  await remoto.tap(remoto.poll);
  await zoomDialog(page).getByRole('button', { name: 'Ir votar' }).click();
  await expect(zoomDialog(page)).toHaveCount(0);
  await expect(plateia.option('Concordo')).toBeVisible();

  expectNoPageErrors(remoto, plateia);
  await Promise.all([remoto.close(), plateia.close()]);
});

test('looking back says how far, and a vote still shows up', async ({ browser, request }) => {
  const room = await openTestRoom(request);
  const { remoto, plateia } = await join(browser, room);
  const page = plateia.page;
  for (let n = 2; n <= 3; n += 1) {
    await remoto.next();
    await plateia.expectSlide(n, room);
  }
  const back = page.getByRole('button', { name: /^Voltar ao vivo/ });
  const previous = page.getByRole('button', { name: 'Slide anterior' });
  const next = page.getByRole('button', { name: 'Próximo slide' });
  // Nothing that was not shown yet.
  await expect(next).toHaveCount(0);
  await expect(back).toHaveCount(0);

  await previous.click();
  await previous.click();
  await plateia.expectSlide(1, room);
  await expect(back).toContainText('2 slides atrás');
  await remoto.next();
  await expect(back).toContainText('3 slides atrás');
  await plateia.expectSlide(1, room);

  await remoto.tap(remoto.poll);
  await expect(plateia.option('Concordo')).toBeVisible();
  await plateia.expectSlideImage(4, room.titleOf(4));
  await remoto.tap(remoto.poll);
  await plateia.expectSlide(1, room);

  await back.click();
  await plateia.expectSlide(4, room);
  await expect(back).toHaveCount(0);

  expectNoPageErrors(remoto, plateia);
  await Promise.all([remoto.close(), plateia.close()]);
});

test('links are opened, copied and shared from the phone', async ({ browser, request }) => {
  const room = await openTestRoom(request);
  const { remoto, plateia } = await join(browser, room);
  const page = plateia.page;
  await plateia.context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
  await remoto.next();
  await remoto.next();
  await plateia.expectSlide(3, room);

  // The links of this slide first, then the others by slide.
  await expect(page.getByRole('heading', { name: 'Links deste slide' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Links de outros slides' })).toBeVisible();
  await expect(page.getByRole('heading', { name: `Slide 2: ${room.titleOf(2)}` })).toBeVisible();
  const map = page.getByRole('link', { name: /Mapa aberto do calor/ });
  await expect(map).toHaveAttribute('target', '_blank');
  await expect(map).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(map).toContainText('example.com');

  const copy = page.getByRole('button', { name: /Mapa aberto do calor/ });
  await copy.click();
  await expect(copy).toContainText('Copiado');
  expect(await clipboard()).toBe('https://example.com/mapa-do-calor');
  await page.getByRole('button', { name: 'Copiar todos' }).click();
  await expect(page.getByText('Links copiados.')).toBeVisible();
  for (const link of room.links) expect(await clipboard()).toContain(link.url);

  // Without a clipboard the address is shown, already selected.
  await page.evaluate(() =>
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true }),
  );
  await page.getByRole('button', { name: /Ata da oficina/ }).click();
  const field = page.getByRole('textbox', { name: 'Selecione e copie' });
  await expect(field).toHaveValue('https://example.net/ata?ano=2026');
  await expect(field).toBeFocused();
  await page.getByRole('button', { name: 'Copiar todos' }).click();
  await expect(page.getByText('Não deu para copiar.')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Selecione e copie' })).toHaveCount(2);

  // The share button is there only where the phone has a share menu.
  const share = page.getByRole('button', { name: 'Compartilhar' });
  const sharer = await Plateia.open(browser);
  await sharer.context.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'share', {
      configurable: true,
      value: (data: ShareData) => {
        document.documentElement.dataset.shared = data.url;
        return Promise.resolve();
      },
    });
  });
  await sharer.page.goto(`/j/${room.code}`);
  await sharer.page.getByRole('button', { name: 'Compartilhar' }).click();
  await expect(sharer.page.locator('html')).toHaveAttribute('data-shared', /\/j\//);
  await plateia.context.addInitScript(() => {
    Reflect.deleteProperty(Navigator.prototype, 'share');
  });
  await page.reload();
  await plateia.expectSlide(3, room);
  await expect(page.getByRole('button', { name: 'Copiar todos' })).toBeVisible();
  await expect(share).toHaveCount(0);

  // The page of links keeps the same ways, after the talk.
  await remoto.end();
  await expect(plateia.linksTitle).toBeVisible();
  await plateia.expectLinksPage(room, 3);
  await page.getByRole('button', { name: /Guia de arborização/ }).click();
  expect(await clipboard()).toBe('https://example.org/arborizacao');
  await expect(sharer.page.getByRole('button', { name: 'Compartilhar' })).toBeVisible();

  expectNoPageErrors(remoto, plateia, sharer);
  await Promise.all([remoto.close(), plateia.close(), sharer.close()]);
});

test('a paused slide leaves number, title, links and reactions on the phones', async ({
  browser,
  request,
}) => {
  const room = await openTestRoom(request);
  const { remoto, plateia } = await join(browser, room);
  const page = plateia.page;
  const frames = sent(plateia);
  await page.reload();
  await remoto.next();
  await plateia.expectSlide(2, room);
  await plateia.expectSlideImage(2, room.titleOf(2));
  await zoomButton(page).click();
  await expect(zoomDialog(page)).toBeVisible();

  await remoto.tap(pause(remoto.page));
  await expect(page.getByText('O apresentador pausou a imagem.')).toBeVisible();
  // The enlarged copy goes too.
  await expect(zoomDialog(page)).toHaveCount(0);
  await expect(page.locator('img')).toHaveCount(0);
  await expect(zoomButton(page)).toHaveCount(0);
  await plateia.expectSlide(2, room);
  await expect(page.getByRole('link', { name: /Guia de arborização/ })).toBeVisible();

  await page.getByRole('button', { name: 'Palmas' }).click();
  await expect(page.getByText('Enviado')).toBeVisible();
  await expect
    .poll(() => frames.filter((frame) => frame.type === 'react'))
    .toEqual([{ type: 'react', kind: 'clap', count: 1 }]);
  await expect(page.getByText('Enviado')).toHaveCount(0);

  await remoto.tap(paused(remoto.page));
  await plateia.expectSlideImage(2, room.titleOf(2));
  await expect(page.getByText('O apresentador pausou a imagem.')).toHaveCount(0);

  expectNoPageErrors(remoto, plateia);
  await Promise.all([remoto.close(), plateia.close()]);
});

test('notes stay on the remote, at the size chosen on that phone', async ({ browser, request }) => {
  const secret = 'Nota que a plateia nunca pode receber';
  const room = await openTestRoom(request, { notes: { '1': secret, '2': `${secret}, de novo` } });
  const remoto = await Remoto.open(browser);
  const plateia = await Plateia.open(browser);
  const toRemote = received(remoto);
  const toAudience = received(plateia);
  await remoto.scan(room);
  await plateia.enter(room);

  const note = remoto.page.getByText(secret, { exact: true }).first();
  await expect(note).toBeVisible();
  await expect(remoto.page.getByText(`A seguir${room.titleOf(2)}`)).toBeVisible();
  await expect(note).toHaveCSS('font-size', '19px');
  await remoto.openOptions();
  await remoto.page.getByRole('button', { name: 'Letra maior' }).click();
  await remoto.page.getByRole('button', { name: 'Letra maior' }).click();
  await remoto.page.getByRole('button', { name: 'Fechar' }).click();
  await expect(note).toHaveCSS('font-size', '26px');
  await remoto.page.reload();
  await expect(note).toHaveCSS('font-size', '26px');

  await remoto.next();
  await plateia.expectSlide(2, room);
  await expect(remoto.page.getByText(`${secret}, de novo`)).toBeVisible();

  expect(toAudience.length).toBeGreaterThan(0);
  expect(JSON.stringify(toAudience)).not.toContain(secret);
  expect(JSON.stringify(toAudience)).not.toContain('notesBySlide');
  // The check above would pass on an empty recording: the same notes did reach the remote.
  expect(JSON.stringify(toRemote)).toContain(secret);
  const fallback = await request.get(`/api/j/${room.code}/state?pid=${'a'.repeat(32)}`);
  expect(await fallback.text()).not.toContain(secret);
  expect(await plateia.page.content()).not.toContain(secret);

  expectNoPageErrors(remoto, plateia);
  await Promise.all([remoto.close(), plateia.close()]);
});

test('the timer shows the pace and starts over only when confirmed; the vote too', async ({
  browser,
  request,
}) => {
  const room = await openTestRoom(request, {
    slideTitles: SLIDE_TITLES.slice(0, 4),
    plannedMinutes: 40,
  });
  const { remoto, plateia } = await join(browser, room);
  const page = remoto.page;
  const timer = page.getByRole('timer');
  await expect(timer).toContainText('de 40 min');
  await expect(timer).toContainText('No tempo');
  await remoto.next();
  await remoto.next();
  await remoto.next();
  // Ten minutes a slide: the fourth in the first minute is far ahead.
  await expect(timer).toContainText('29 min adiantado');
  await expect(timer).toContainText(/00:0[3-9]|00:[1-5]\d/, { timeout: 15_000 });

  const confirm = page.getByRole('dialog', { name: 'Zerar o cronômetro?' });
  await remoto.openOptions();
  await page.getByRole('button', { name: 'Zerar cronômetro' }).click();
  await confirm.getByRole('button', { name: 'Fechar' }).click();
  await expect(timer).not.toContainText(/00:0[0-2]/);
  await remoto.openOptions();
  await page.getByRole('button', { name: 'Zerar cronômetro' }).click();
  await confirm.getByRole('button', { name: 'Sim, zerar o tempo' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(timer).toContainText(/00:0[0-2]/);

  // Without an open vote there is nothing to clear.
  await remoto.openOptions();
  await expect(page.getByRole('button', { name: 'Zerar votação' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Fechar' }).click();
  await remoto.tap(remoto.poll);
  await plateia.option('Concordo').click();
  await expect(remoto.poll).toContainText('1 a 0');
  await remoto.openOptions();
  await page.getByRole('button', { name: 'Zerar votação' }).click();
  await page.getByRole('button', { name: 'Sim, zerar os votos' }).click();
  await expect(remoto.poll).toContainText('0 a 0');
  await plateia.expectScore(0, 0);
  await remoto.tap(remoto.poll);
  await expect(remoto.poll).toHaveAttribute('aria-pressed', 'false');

  expectNoPageErrors(remoto, plateia);
  await Promise.all([remoto.close(), plateia.close()]);
});

test('a finger on the preview points at the same place of the picture on the wall', async ({
  browser,
  request,
}) => {
  const room = await openTestRoom(request);
  const telao = await Telao.open(browser);
  const wall = received(telao);
  await telao.pair(room);
  // A short phone: the preview has bands at its sides, which are not part of the picture.
  const remoto = await Remoto.open(browser, { viewport: { width: 320, height: 568 } });
  await remoto.scan(room);
  const page = remoto.page;
  const preview = page.getByRole('img', { name: `Slide 1: ${room.titleOf(1)}` });
  const image = await preview.boundingBox();
  if (!image) throw new Error('no preview');
  expect(image.x).toBeGreaterThan(10);

  const pointed = () => wall.filter((frame) => frame.type === 'pointer');
  const at = (x: number, y: number) =>
    [image.x + image.width * x, image.y + image.height * y] as const;
  const near = (value: unknown, wanted: number) =>
    expect(Math.abs(Number(value) - wanted)).toBeLessThan(0.02);

  await page.getByRole('button', { name: 'Ponteiro' }).click();
  const pad = page.getByRole('application', { name: /^Área do ponteiro/ });
  await expect(page.getByRole('button', { name: 'Laser' })).toHaveAttribute('aria-pressed', 'true');

  // A touch on the band beside the picture points at nothing.
  await page.mouse.click(4, image.y + image.height / 2);
  await page.mouse.move(...at(0.25, 0.25));
  await page.mouse.down();
  await expect.poll(() => pointed().length).toBe(1);
  near(pointed()[0]?.x, 0.25);
  near(pointed()[0]?.y, 0.25);
  expect(pointed()[0]?.mode).toBe('laser');
  await page.mouse.move(...at(0.75, 0.6), { steps: 30 });
  await expect.poll(() => Number(pointed().at(-1)?.x)).toBeGreaterThan(0.74);
  near(pointed().at(-1)?.y, 0.6);
  // Past the edge of the preview, over the buttons: it stays at the edge and presses nothing.
  await page.mouse.move(image.x + image.width + 200, 560, { steps: 5 });
  await expect.poll(() => pointed().at(-1)?.x).toBe(1);
  await page.mouse.up();
  await expect.poll(() => pointed().at(-1)).toEqual({ type: 'pointer', off: true });
  await remoto.expectSlide(1, room);
  await telao.expectSlide(1, room);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);

  wall.length = 0;
  await page.getByRole('button', { name: 'Holofote' }).click();
  await page.mouse.click(...at(0.5, 0.5));
  await expect.poll(() => pointed().at(-1)).toEqual({ type: 'pointer', off: true });
  const tap = pointed().find((frame) => frame.tap === true);
  expect(tap?.mode).toBe('spotlight');
  near(tap?.x, 0.5);

  await page.getByRole('button', { name: 'Desligar' }).click();
  await expect(pad).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Ponteiro' })).toBeVisible();

  expectNoPageErrors(telao, remoto);
  await Promise.all([telao.close(), remoto.close()]);
});

test('the remote says when nobody is there and when the screen may go dark', async ({
  browser,
  request,
}) => {
  const room = await openTestRoom(request);
  const remoto = await Remoto.open(browser);
  await remoto.context.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'wakeLock', {
      configurable: true,
      value: { request: () => Promise.reject(new DOMException('no', 'NotAllowedError')) },
    });
  });
  await remoto.scan(room);
  const page = remoto.page;
  await expect(page.getByText('Telão sem conexão. Use o teclado ou o passador.')).toBeVisible();
  await expect(page.getByText('Ninguém na sala ainda.')).toBeVisible();
  await page.getByRole('button', { name: 'Ponteiro' }).click();
  await expect(page.getByText('O celular não deixou segurar a tela acesa.')).toBeVisible();
  await page.getByRole('button', { name: 'Entendi' }).click();
  await expect(page.getByText('O celular não deixou segurar a tela acesa.')).toHaveCount(0);

  expectNoPageErrors(remoto);
  await remoto.close();
});

/** Words of a button that do not fit inside it, or buttons that do not fit in the window. */
function spills(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found: string[] = [];
    const outside = (inner: DOMRect, outer: DOMRect, slack: number) =>
      inner.left < outer.left - slack ||
      inner.right > outer.right + slack ||
      inner.top < outer.top - slack ||
      inner.bottom > outer.bottom + slack;
    const view = new DOMRect(0, 0, window.innerWidth, window.innerHeight);
    const open = document.querySelector('dialog[open]');
    for (const button of (open ?? document).querySelectorAll('button')) {
      const box = button.getBoundingClientRect();
      if (box.width === 0) continue;
      const name = (button.textContent ?? '').replace(/\s+/g, ' ').trim();
      // A dialog taller than a phone lying down scrolls: only its sides are checked there.
      if (!open && outside(box, view, 0.5)) found.push(`"${name}" leaves the window`);
      if (box.height < 47.5 || box.width < 47.5) {
        found.push(`"${name}" is ${Math.round(box.width)}x${Math.round(box.height)}`);
      }
      const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent?.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const rect of range.getClientRects()) {
          if (outside(rect, box, 2)) found.push(`"${node.textContent.trim()}" spills of "${name}"`);
        }
      }
    }
    return found;
  });
}

test('the new controls of the remote fit from 320x568 to 844x390, without the font @webkit', async ({
  browser,
  request,
}) => {
  const room = await openTestRoom(request);
  const remoto = await Remoto.open(browser, { viewport: { width: 320, height: 568 } });
  await remoto.page.route('**/*.woff2', (route) => route.abort());
  await remoto.scan(room);
  const page = remoto.page;
  const check = async (state: string) => {
    for (const viewport of [
      { width: 320, height: 568 },
      { width: 390, height: 844 },
      { width: 568, height: 320 },
      { width: 844, height: 390 },
    ]) {
      await page.setViewportSize(viewport);
      await expect
        .soft(async () => expect(await spills(page)).toEqual([]))
        .toPass({ timeout: 3000 });
      expect
        .soft(await spills(page), `${state} at ${viewport.width}x${viewport.height}`)
        .toEqual([]);
    }
    await page.setViewportSize({ width: 320, height: 568 });
  };
  await remoto.tap(remoto.poll);
  await check('open vote');
  await page.getByRole('button', { name: 'Ponteiro' }).click();
  await check('pointing');
  await remoto.openOptions();
  await check('options');
  await page.getByRole('button', { name: 'Zerar votação' }).click();
  await check('confirmation');

  expectNoPageErrors(remoto);
  await remoto.close();
});

async function expectAccessible(page: Page, state: string): Promise<void> {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const grave = violations
    .filter((each) => each.impact === 'serious' || each.impact === 'critical')
    .map((each) => `${each.id}: ${each.nodes.map((node) => node.target.join(' ')).join(' | ')}`);
  expect.soft(grave, state).toEqual([]);
}

for (const theme of ['ultravioleta', 'escura'] as const) {
  test(`[S6] axe finds nothing serious on the phones, theme ${theme}`, async ({
    browser,
    request,
  }) => {
    const room = await openThemedRoom(request, theme);
    const { remoto, plateia } = await join(browser, room);
    const page = plateia.page;
    const check = (screen: Page, state: string) => expectAccessible(screen, `${theme}: ${state}`);

    await remoto.next();
    await remoto.next();
    await plateia.expectSlide(3, room);
    await plateia.expectSlideImage(3, room.titleOf(3));
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    // White paper or ink: the theme really changes what is read.
    await expect(page.locator('body')).toHaveCSS(
      'background-color',
      theme === 'escura' ? 'rgb(20, 8, 51)' : 'rgb(255, 255, 255)',
    );
    await check(page, 'live with links');
    await page.getByRole('button', { name: 'Slide anterior' }).click();
    await page.getByRole('button', { name: 'Palmas' }).click();
    await check(page, 'looking back, reaction sent');
    await zoomButton(page).click();
    await expect(zoomDialog(page)).toBeVisible();
    await check(page, 'enlarged');
    await remoto.tap(pause(remoto.page));
    await page.keyboard.press('Escape');
    await check(page, 'looking back while paused');

    await check(remoto.page, 'remote');
    await remoto.page.getByRole('button', { name: 'Ponteiro' }).click();
    await check(remoto.page, 'remote pointing');
    await remoto.tap(remoto.poll);
    await plateia.option('Concordo').click();
    await plateia.expectScore(1, 0);
    await check(page, 'voted');
    await remoto.openOptions();
    await check(remoto.page, 'remote options');
    await remoto.page.getByRole('button', { name: 'Zerar votação' }).click();
    await check(remoto.page, 'remote confirmation');
    await remoto.page.getByRole('button', { name: 'Fechar' }).click();

    await remoto.end();
    await expect(plateia.linksTitle).toBeVisible();
    await page.evaluate(() =>
      Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true }),
    );
    await page.getByRole('button', { name: /Guia de arborização/ }).click();
    await page.getByRole('button', { name: 'Copiar todos' }).click();
    await check(page, 'links, copying by hand');
    await check(remoto.page, 'remote ended');

    expectNoPageErrors(remoto, plateia);
    await Promise.all([remoto.close(), plateia.close()]);
  });
}
