/*
 * The big screen: the laser and the spotlight of the presenter, the dark room theme and the
 * states it can be in.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { closeImageBrowser } from './support/images.ts';
import { blockWebSockets, Remoto, Screen, Telao } from './support/pages.ts';
import { openTestRoom, type TestRoom } from './support/room.ts';

test.afterAll(closeImageBrowser);

const INK = [20, 8, 51];
const BLUE = [69, 196, 255];
const PAPER = 'rgb(255, 255, 255)';
const INK_CSS = 'rgb(20, 8, 51)';

const canvasOf = (telao: Telao) => telao.page.locator('canvas.ponteiro');

/** Red, green, blue and alpha of the canvas at a fraction of the picture. */
function pixel(telao: Telao, x: number, y: number): Promise<number[]> {
  return canvasOf(telao).evaluate(
    (node, at) => {
      const canvas = node as HTMLCanvasElement;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no 2d context');
      const column = Math.min(Math.floor(at.x * canvas.width), canvas.width - 1);
      const row = Math.min(Math.floor(at.y * canvas.height), canvas.height - 1);
      return [...context.getImageData(column, row, 1, 1).data];
    },
    { x, y },
  );
}

/** How many pixels of the canvas have anything on them. */
function painted(telao: Telao): Promise<number> {
  return canvasOf(telao).evaluate((node) => {
    const canvas = node as HTMLCanvasElement;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no 2d context');
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    let count = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] !== 0) count += 1;
    return count;
  });
}

/**
 * Resolves on a frame with something drawn around a point and nothing in the corner. Both are
 * read from the same frame: while the finger is still down, the shade covers the corner too.
 */
async function ringWithoutShade(telao: Telao, x: number, y: number): Promise<void> {
  const canvas = await canvasOf(telao).elementHandle();
  await telao.page.waitForFunction(
    ([node, column, row]) => {
      const { width, height } = node as HTMLCanvasElement;
      const context = (node as HTMLCanvasElement).getContext('2d');
      if (!context) throw new Error('no 2d context');
      const reach = Math.round(width * 0.07);
      const { data } = context.getImageData(
        Math.round(width * column) - reach,
        Math.round(height * row) - reach,
        2 * reach,
        2 * reach,
      );
      const corner = context.getImageData(
        Math.round(width * 0.05),
        Math.round(height * 0.05),
        1,
        1,
      ).data;
      return corner[3] === 0 && data.some((value, i) => i % 4 === 3 && value > 0);
    },
    [canvas, x, y] as const,
    { polling: 'raf', timeout: 10_000 },
  );
}

const near = (colour: readonly number[]) => (seen: number[]) =>
  seen[3] === 255 && colour.every((channel, i) => Math.abs(channel - (seen[i] ?? 0)) <= 3);

async function expectDot(telao: Telao, x: number, y: number): Promise<void> {
  const isDot = near(BLUE);
  await expect.poll(async () => isDot(await pixel(telao, x, y))).toBe(true);
}

/** The remote in pointer mode, with its preview as the pad. */
async function pointing(browser: Browser, room: TestRoom) {
  const remoto = await Remoto.open(browser);
  await remoto.scan(room);

  async function pad(slide: number) {
    const preview = remoto.page.getByRole('img', {
      name: `Slide ${slide}: ${room.titleOf(slide)}`,
    });
    const picture = await preview.boundingBox();
    if (!picture) throw new Error('no preview');
    const move = (x: number, y: number) =>
      remoto.page.mouse.move(picture.x + picture.width * x, picture.y + picture.height * y);
    return {
      async press(x: number, y: number) {
        await move(x, y);
        await remoto.page.mouse.down();
      },
      move,
      release: () => remoto.page.mouse.up(),
    };
  }

  const start = () => remoto.page.getByRole('button', { name: 'Ponteiro' }).click();
  return { remoto, pad, start };
}

/** The canvas lies exactly over the picture of the slide, and nowhere else. */
async function expectOverPicture(telao: Telao, room: TestRoom, slide: number) {
  const picture = await telao.page
    .getByRole('img', { name: `Slide ${slide}: ${room.titleOf(slide)}` })
    .boundingBox();
  const canvas = await canvasOf(telao).boundingBox();
  if (!picture || !canvas) throw new Error('nothing to measure');
  for (const side of ['x', 'y', 'width', 'height'] as const) {
    expect(Math.abs(canvas[side] - picture[side]), side).toBeLessThan(1);
  }
  return canvas;
}

function frames(screen: Screen): Record<string, unknown>[] {
  const seen: Record<string, unknown>[] = [];
  screen.page.on('websocket', (socket) => {
    socket.on('framereceived', ({ payload }) => {
      if (typeof payload === 'string') seen.push(JSON.parse(payload) as Record<string, unknown>);
    });
  });
  return seen;
}

for (const viewport of [
  { width: 1280, height: 720 },
  { width: 1024, height: 768 },
]) {
  test(`the laser shows at its place on a ${viewport.width}×${viewport.height} wall`, async ({
    browser,
    request,
  }) => {
    const room = await openTestRoom(request);
    const telao = await Telao.open(browser, { viewport });
    await telao.pair(room);
    const { remoto, pad, start } = await pointing(browser, room);
    await remoto.next();
    await telao.expectSlide(2, room);
    await telao.expectSlideImage(2, room.titleOf(2));
    await start();
    const finger = await pad(2);

    const canvas = await expectOverPicture(telao, room, 2);
    const qr = await telao.qr().boundingBox();
    expect(canvas.x + canvas.width).toBeLessThanOrEqual((qr?.x ?? 0) + 0.5);
    // The picture has a band above and below it, deeper on a 4:3 wall, which is not part of it.
    const band = viewport.height === 768 ? 136 : 50;
    expect(Math.abs(canvas.y - band)).toBeLessThan(2);
    await expect(canvasOf(telao)).toHaveAttribute('aria-hidden', 'true');
    await expect(canvasOf(telao)).toHaveCSS('pointer-events', 'none');
    expect(await painted(telao)).toBe(0);

    await finger.press(0.25, 0.75);
    await expectDot(telao, 0.25, 0.75);
    expect((await pixel(telao, 0.6, 0.3))[3]).toBe(0);
    await finger.move(0.7, 0.2);
    await expectDot(telao, 0.7, 0.2);
    await finger.release();
    await expect.poll(() => painted(telao)).toBe(0);

    // Held still at the very edge: nothing of it falls on the side column.
    await expect(telao.page.getByText('Pronto para ficar sem internet')).toHaveCount(0, {
      timeout: 15_000,
    });
    const column = {
      x: Math.ceil(canvas.x + canvas.width),
      y: 0,
      width: Math.floor(viewport.width - canvas.x - canvas.width),
      height: viewport.height,
    };
    const before = await telao.page.screenshot({ clip: column });
    await finger.press(0.995, 0.5);
    await expectDot(telao, 0.995, 0.5);
    expect((await telao.page.screenshot({ clip: column })).equals(before)).toBe(true);
    await finger.release();

    // The slide changes under a finger that is still down.
    await finger.press(0.5, 0.5);
    await expectDot(telao, 0.5, 0.5);
    await telao.page.keyboard.press('ArrowRight');
    await telao.expectSlide(3, room);
    expect(await painted(telao)).toBe(0);
    await finger.release();

    expect([...telao.errors, ...remoto.errors]).toEqual([]);
    await Promise.all([telao.close(), remoto.close()]);
  });
}

test('a pointer that did not move brings nothing back to the big screen', async ({
  browser,
  request,
}) => {
  const room = await openTestRoom(request);
  const telao = await Telao.open(browser);
  await telao.pair(room);
  const { page } = telao;
  const fullscreen = page.getByRole('button', { name: 'Tela cheia' });
  await page.mouse.move(300, 300);
  await page.mouse.move(340, 320);
  await expect(fullscreen).toBeVisible();
  await expect(fullscreen).toHaveCount(0);

  await page.evaluate(async () => {
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: 340, clientY: 320 }));
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
  expect(await fullscreen.count()).toBe(0);

  await page.mouse.move(380, 340);
  await expect(fullscreen).toBeVisible();
  expect(telao.errors).toEqual([]);
  await telao.close();
});

test('the spotlight darkens all but a circle, and a tap leaves a ring', async ({
  browser,
  request,
}) => {
  const room = await openTestRoom(request);
  const telao = await Telao.open(browser);
  await telao.pair(room);
  const { remoto, pad, start } = await pointing(browser, room);
  await remoto.next();
  await telao.expectSlide(2, room);
  await start();
  await remoto.page.getByRole('button', { name: 'Holofote' }).click();
  const finger = await pad(2);

  await finger.press(0.5, 0.5);
  await expect.poll(async () => (await pixel(telao, 0.05, 0.05))[3]).toBeGreaterThan(180);
  const [red, green, blue] = await pixel(telao, 0.95, 0.95);
  [red, green, blue].forEach((channel, i) =>
    expect(Math.abs((channel ?? 0) - (INK[i] ?? 0))).toBeLessThanOrEqual(3),
  );
  expect((await pixel(telao, 0.5, 0.5))[3]).toBe(0);
  expect((await pixel(telao, 0.57, 0.5))[3]).toBe(0);
  expect((await pixel(telao, 0.68, 0.5))[3]).toBeGreaterThan(180);
  await finger.release();
  await expect.poll(() => painted(telao)).toBe(0);

  // A quick touch: a ring that stays a moment after the finger left.
  const ringAlone = ringWithoutShade(telao, 0.3, 0.4);
  await finger.press(0.3, 0.4);
  await finger.release();
  await ringAlone;
  await expect.poll(() => painted(telao)).toBe(0);

  expect([...telao.errors, ...remoto.errors]).toEqual([]);
  await Promise.all([telao.close(), remoto.close()]);
});

test('the pointer stays on the picture, and yields to black screen and large QR', async ({
  browser,
  request,
}) => {
  const room = await openTestRoom(request);
  const telao = await Telao.open(browser, { reducedMotion: 'reduce' });
  const wall = frames(telao);
  await telao.pair(room);
  const { remoto, pad, start } = await pointing(browser, room);
  await start();

  // The opening slide is small, in the corner: the pointer is as small as it is.
  const cover = await expectOverPicture(telao, room, 1);
  expect(cover.width).toBeLessThan(600);
  let finger = await pad(1);
  await finger.press(0.5, 0.5);
  await expectDot(telao, 0.5, 0.5);
  await finger.release();
  await expect.poll(() => painted(telao)).toBe(0);

  // During a poll the picture is smaller, and the pointer never reaches the band under it.
  await remoto.next();
  await telao.expectSlide(2, room);
  await remoto.tap(remoto.poll);
  await telao.expectScore(0, 0);
  const canvas = await expectOverPicture(telao, room, 2);
  const band = await telao.score('Concordo').boundingBox();
  expect(canvas.y + canvas.height).toBeLessThanOrEqual((band?.y ?? 0) + 0.5);
  finger = await pad(2);
  await finger.press(0.2, 0.8);
  await expectDot(telao, 0.2, 0.8);
  await finger.release();

  // Behind the black screen and the large QR nothing is drawn, whatever the phone sends.
  const covers = [
    { control: remoto.blackout, up: () => telao.expectBlack(true) },
    {
      control: remoto.expandQr,
      up: () => expect.poll(() => telao.largestQr()).toBeGreaterThan(560),
    },
  ];
  for (const { control, up } of covers) {
    await remoto.tap(control);
    await up();
    const heard = () => wall.filter((frame) => frame.type === 'pointer' && !frame.off).length;
    const before = heard();
    await finger.press(0.5, 0.5);
    await expect.poll(heard).toBeGreaterThan(before);
    expect(await painted(telao)).toBe(0);
    await finger.release();
    await remoto.tap(control);
  }

  expect([...telao.errors, ...remoto.errors]).toEqual([]);
  await Promise.all([telao.close(), remoto.close()]);
});

test('the dark room theme comes with the presentation, and T changes it here', async ({
  browser,
  request,
}) => {
  const room = await openTestRoom(request, { theme: 'escura' });
  const telao = await Telao.open(browser);
  await telao.pair(room);
  const root = telao.page.locator('[data-theme]');
  const invitation = telao.page.getByText('Sem conta e sem aplicativo').locator('..');
  await expect(root).toHaveAttribute('data-theme', 'escura');
  await expect(invitation).toHaveCSS('background-color', INK_CSS);

  await telao.page.keyboard.press('t');
  await expect(root).toHaveAttribute('data-theme', 'ultravioleta');
  await expect(invitation).toHaveCSS('background-color', PAPER);
  await telao.page.reload();
  await telao.expectSlide(1, room);
  await expect(root).toHaveAttribute('data-theme', 'ultravioleta');

  await telao.page.keyboard.press('T');
  await expect(root).toHaveAttribute('data-theme', 'escura');
  // The page of the PIN knows no room: it keeps what this computer last showed.
  await telao.page.goto('/screen');
  await expect(root).toHaveAttribute('data-theme', 'escura');
  await expect(root).toHaveCSS('background-color', INK_CSS);

  expect(telao.errors).toEqual([]);
  await telao.close();
});

test('a wrong PIN, a spent PIN, lost access and no connection each say what to do', async ({
  browser,
  request,
}) => {
  const room = await openTestRoom(request);
  const telao = await Telao.open(browser);
  const page = telao.page;
  const open = async (pin: string) => {
    await page.getByLabel('PIN do telão').fill(pin);
    await page.getByRole('button', { name: 'Abrir telão' }).click();
  };
  await page.goto('/screen');
  await page.getByLabel('Código da sala').fill(room.code);
  const wrong = room.screenPin === '000000' ? '111111' : '000000';
  await open(wrong);
  await expect(page.getByRole('alert')).toContainText('PIN incorreto');
  // The fifth mistake spends the PIN.
  for (let attempt = 2; attempt <= 5; attempt += 1) {
    const answered = page.waitForResponse('**/api/pair');
    await open(wrong);
    await answered;
  }
  await expect(page.getByRole('alert')).toContainText('O PIN venceu');

  const fresh = await openTestRoom(request);
  await telao.pair(fresh);
  await telao.context.clearCookies();
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('Este navegador não tem acesso à sala');
  await expect(page.getByLabel('Código da sala')).toHaveValue(fresh.code);
  expect(telao.errors).toEqual([]);
  await telao.close();

  // Paired, and then the network does not let the live connection through.
  const blocked = await Telao.open(browser);
  await blockWebSockets(blocked);
  const another = await openTestRoom(request);
  await blocked.page.goto('/screen');
  await blocked.page.getByLabel('Código da sala').fill(another.code);
  await blocked.page.getByLabel('PIN do telão').fill(another.screenPin);
  await blocked.page.getByRole('button', { name: 'Abrir telão' }).click();
  await expect(blocked.page.getByRole('heading', { name: 'Reconectando' })).toBeVisible();
  await expect(blocked.page.getByText('o telão tenta de novo sozinho')).toBeVisible();
  await blocked.close();
});

async function expectAccessible(page: Page, state: string): Promise<void> {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const grave = violations
    .filter((each) => each.impact === 'serious' || each.impact === 'critical')
    .map((each) => `${each.id}: ${each.nodes.map((node) => node.target.join(' ')).join(' | ')}`);
  expect.soft(grave, state).toEqual([]);
}

for (const theme of ['ultravioleta', 'escura'] as const) {
  test(`[S6] axe finds nothing serious on the big screen, theme ${theme}`, async ({
    browser,
    request,
  }) => {
    const room = await openTestRoom(request, { theme });
    const telao = await Telao.open(browser);
    const page = telao.page;
    const check = (state: string) => expectAccessible(page, `${theme}: ${state}`);
    await telao.pair(room);
    await expect(page.locator('[data-theme]')).toHaveAttribute('data-theme', theme);
    await check('opening slide');
    const remoto = await Remoto.open(browser);
    await remoto.scan(room);
    await remoto.next();
    await telao.expectSlide(2, room);
    await page.mouse.move(200, 200);
    await check('common slide with the full screen button');
    await remoto.tap(remoto.poll);
    await telao.expectScore(0, 0);
    await check('poll');
    await remoto.tap(remoto.expandQr);
    await expect.poll(() => telao.largestQr()).toBeGreaterThan(560);
    await check('large QR');
    await remoto.tap(remoto.expandQr);
    await remoto.tap(remoto.blackout);
    await telao.expectBlack(true);
    await check('black screen');
    await remoto.tap(remoto.blackout);

    // A second screen takes the place of this one.
    const paired = await request.post(`/api/rooms/${room.id}/pair`, {
      headers: { authorization: `Bearer ${room.owner.token}` },
      data: { kind: 'screen' },
    });
    const { pin } = (await paired.json()) as { pin: string };
    const second = await Telao.open(browser);
    await second.page.goto('/screen');
    await second.page.getByLabel('Código da sala').fill(room.code);
    await second.page.getByLabel('PIN do telão').fill(pin);
    await second.page.getByRole('button', { name: 'Abrir telão' }).click();
    await expect(page.getByRole('heading', { name: 'Outro telão assumiu' })).toBeVisible();
    await check('replaced');

    await remoto.end();
    await expect(
      second.page.getByRole('heading', { name: 'Obrigado por acompanhar' }),
    ).toBeVisible();
    await expect(second.page.getByText(/Os links continuam no ar até/)).toBeVisible();
    await expectAccessible(second.page, `${theme}: ended`);

    await page.getByRole('button', { name: 'Digitar código e PIN' }).click();
    await expect(page.getByRole('button', { name: 'Abrir telão' })).toBeVisible();
    await expect(page.locator('[data-theme]')).toHaveAttribute('data-theme', theme);
    await check('pairing');
    await page.getByRole('button', { name: 'Abrir telão' }).click();
    await check('pairing with errors');

    expect([...telao.errors, ...second.errors, ...remoto.errors]).toEqual([]);
    await Promise.all([telao.close(), second.close(), remoto.close()]);
  });
}
