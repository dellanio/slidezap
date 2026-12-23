/*
 * A talk seen from its three devices: the big screen at the venue, the phone of the presenter
 * and the phones of the audience, each in a browser context of its own.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { closeImageBrowser } from './support/images.ts';
import { blockWebSockets, cuttableNetwork, Plateia, Remoto, Telao } from './support/pages.ts';
import { openTestRoom, SLIDE_TITLES, type TestRoom } from './support/room.ts';

/** Budget for a change to reach the other devices. Shared CI runners get more room. */
const SYNC_MS = process.env.CI ? 1000 : 300;

interface Talk {
  telao: Telao;
  remoto: Remoto;
  plateia: Plateia;
}

async function joinTalk(browser: Browser, room: TestRoom): Promise<Talk> {
  const telao = await Telao.open(browser);
  await telao.pair(room);
  const remoto = await Remoto.open(browser);
  await remoto.scan(room);
  const plateia = await Plateia.open(browser);
  await plateia.enter(room);
  return { telao, remoto, plateia };
}

function expectNoPageErrors(...screens: { errors: string[] }[]): void {
  expect(screens.flatMap((screen) => screen.errors)).toEqual([]);
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length / 2;
  return ((sorted[Math.floor(middle - 0.5)] ?? 0) + (sorted[Math.ceil(middle - 0.5)] ?? 0)) / 2;
}

test.afterAll(closeImageBrowser);

test('the remote changes the slide on the wall and on the phones within budget', async ({
  browser,
  request,
}) => {
  const room = await openTestRoom(request, { slideTitles: SLIDE_TITLES });
  const { telao, remoto, plateia } = await joinTalk(browser, room);
  // The secret of the QR leaves the address as soon as it is read.
  expect(new URL(remoto.page.url()).hash).toBe('');

  const times = {
    'wall, element': [] as number[],
    'wall, image': [] as number[],
    'phone, element': [] as number[],
    'phone, image': [] as number[],
  };
  for (let n = 2; n <= 11; n += 1) {
    const tapped = await remoto.next();
    const [wall, phone] = await Promise.all([
      telao.sighting(n, tapped),
      plateia.sighting(n, tapped),
    ]);
    times['wall, element'].push(wall.shown - tapped);
    times['wall, image'].push(wall.loaded - tapped);
    times['phone, element'].push(phone.shown - tapped);
    times['phone, image'].push(phone.loaded - tapped);
    await telao.expectSlide(n, room);
    await plateia.expectSlide(n, room);
  }
  for (const [what, values] of Object.entries(times)) {
    const description = `${what}: median ${median(values)} ms, worst ${Math.max(...values)} ms (${values.join(', ')})`;
    test.info().annotations.push({ type: 'latency', description });
    console.log(description);
    expect.soft(median(values), description).toBeLessThan(SYNC_MS);
  }
  expectNoPageErrors(telao, remoto, plateia);
  await Promise.all([telao.close(), remoto.close(), plateia.close()]);
});

test('going back, reaching the end, black screen and large QR from the remote', async ({
  browser,
  request,
}) => {
  const room = await openTestRoom(request, { slideTitles: SLIDE_TITLES.slice(0, 4) });
  const { telao, remoto, plateia } = await joinTalk(browser, room);
  await expect(remoto.back).toBeDisabled();

  const all = async (n: number) => {
    await Promise.all([
      telao.expectSlide(n, room),
      remoto.expectSlide(n, room),
      plateia.expectSlide(n, room),
    ]);
  };
  for (let n = 2; n <= 3; n += 1) {
    await remoto.next();
    await all(n);
  }
  await remoto.previous();
  await all(2);
  await telao.expectSlideImage(2, room.titleOf(2));

  await remoto.next();
  await all(3);
  await remoto.next();
  await all(4);
  await expect(remoto.forward).toBeDisabled();
  await expect(remoto.page.getByText('Este é o último slide')).toBeVisible();
  await expect(telao.page.getByText('leve os links desta palestra')).toBeVisible();

  await remoto.previous();
  await all(3);

  await remoto.tap(remoto.blackout);
  await expect(remoto.blackout).toHaveAttribute('aria-pressed', 'true');
  await expect(remoto.blackout).toContainText('Ligada');
  await telao.expectBlack(true);
  // The phones go dark with the wall, and the slides passed in the dark come with the light.
  await plateia.expectBlack(true);
  await expect(plateia.page.getByRole('button', { name: 'Palmas', exact: true })).toBeEnabled();
  await remoto.previous();
  await plateia.expectSlide(2, room);
  await plateia.expectBlack(true);
  await remoto.next();
  await remoto.tap(remoto.blackout);
  await expect(remoto.blackout).toHaveAttribute('aria-pressed', 'false');
  await telao.expectBlack(false);
  await plateia.expectBlack(false);
  await plateia.expectSlideImage(3, room.titleOf(3));

  await expect.poll(() => telao.largestQr()).toBeLessThan(200);
  await remoto.tap(remoto.expandQr);
  await expect(remoto.expandQr).toHaveAttribute('aria-pressed', 'true');
  await expect(remoto.expandQr).toContainText('Ampliado');
  await expect.poll(() => telao.largestQr()).toBeGreaterThan(560);
  await remoto.tap(remoto.expandQr);
  await expect.poll(() => telao.largestQr()).toBeLessThan(200);

  expectNoPageErrors(telao, remoto, plateia);
  await Promise.all([telao.close(), remoto.close(), plateia.close()]);
});

test('keyboard and clicker drive the big screen, and a held key counts once', async ({
  browser,
  request,
}) => {
  const room = await openTestRoom(request);
  const { telao, remoto, plateia } = await joinTalk(browser, room);
  const keyboard = telao.page.keyboard;

  const press = async (key: string, expected: number) => {
    await keyboard.press(key);
    await telao.expectSlide(expected, room);
    await plateia.expectSlide(expected, room);
  };
  await press('ArrowRight', 2);
  await press('Space', 3);
  await press('PageDown', 4);
  await press('ArrowLeft', 3);
  await press('PageUp', 2);
  await press('End', 6);
  await press('ArrowRight', 6);
  await press('Home', 1);
  await press('ArrowLeft', 1);

  // A second `down` without `up` is what auto-repeat sends.
  for (let i = 0; i < 5; i += 1) await keyboard.down('ArrowRight');
  await keyboard.up('ArrowRight');
  await telao.expectSlide(2, room);
  // One more press lands on 3: the four repeats moved nothing.
  await press('ArrowRight', 3);

  for (const key of ['b', '.']) {
    await keyboard.press(key);
    await telao.expectBlack(true);
    await expect(remoto.blackout).toHaveAttribute('aria-pressed', 'true');
    await keyboard.press(key);
    await telao.expectBlack(false);
    await expect(remoto.blackout).toHaveAttribute('aria-pressed', 'false');
  }

  // Full screen is up to the browser; it must only not break anything.
  await keyboard.press('f');
  await keyboard.press('f');
  await press('ArrowRight', 4);

  const timer = remoto.page.getByRole('timer');
  await expect(timer).toContainText(/00:(0[3-9]|[1-5]\d)/, { timeout: 15_000 });
  await keyboard.press('r');
  await expect(timer).toContainText(/00:0[0-2]/);

  expectNoPageErrors(telao, remoto, plateia);
  await Promise.all([telao.close(), remoto.close(), plateia.close()]);
});

test('[S2] audience offline for 30 s returns to the right slide within 5 s', async ({
  browser,
  request,
}) => {
  test.setTimeout(150_000);
  const room = await openTestRoom(request);
  const telao = await Telao.open(browser);
  await telao.pair(room);
  const remoto = await Remoto.open(browser);
  await remoto.scan(room);
  const plateia = await Plateia.open(browser);
  const network = await cuttableNetwork(plateia);
  await plateia.enter(room);
  await expect(remoto.page.getByText('1 na sala')).toBeVisible();

  const cutAt = Date.now();
  await network.cut();
  // Proof that it really dropped, on both ends of the socket.
  await expect(plateia.page.getByText('Sem conexão. Tentando de novo…')).toBeVisible();
  await expect(remoto.page.getByText('0 na sala')).toBeVisible();

  for (let n = 2; n <= 4; n += 1) {
    await remoto.next();
    await telao.expectSlide(n, room);
  }
  await plateia.expectSlide(1, room);

  // The one fixed wait of these tests: 30 s of outage is what is being tested.
  await plateia.page.waitForTimeout(Math.max(0, 30_000 - (Date.now() - cutAt)));
  await plateia.expectSlide(1, room);
  expect(network.refused(), 'the page tried to come back and could not').toBeGreaterThan(0);

  const restoredAt = Date.now();
  await network.restore();
  const seen = await plateia.sighting(4, restoredAt);
  const description = `back on slide 4 after ${seen.shown - restoredAt} ms (image ${seen.loaded - restoredAt} ms), ${network.refused()} attempts refused`;
  test.info().annotations.push({ type: 'reconnect', description });
  console.log(description);
  expect(seen.loaded - restoredAt).toBeLessThanOrEqual(5000);
  await plateia.expectSlide(4, room);
  await expect(plateia.page.getByText('Sem conexão. Tentando de novo…')).toHaveCount(0);
  await expect(remoto.page.getByText('1 na sala')).toBeVisible();

  expectNoPageErrors(telao, remoto, plateia);
  await Promise.all([telao.close(), remoto.close(), plateia.close()]);
});

test('the big screen goes on by keyboard without a network and wins when it returns', async ({
  browser,
  request,
}) => {
  const room = await openTestRoom(request);
  const telao = await Telao.open(browser);
  const network = await cuttableNetwork(telao);
  await telao.pair(room);
  const remoto = await Remoto.open(browser);
  await remoto.scan(room);
  const plateia = await Plateia.open(browser);
  await plateia.enter(room);
  const offlineWarning = remoto.page.getByText('Telão sem conexão. Use o teclado ou o passador.');
  await expect(offlineWarning).toHaveCount(0);

  await network.cut();
  await expect(telao.page.getByText('Reconectando').first()).toBeVisible();
  await expect(offlineWarning).toBeVisible({ timeout: 20_000 });

  for (let n = 2; n <= 5; n += 1) {
    await telao.page.keyboard.press('PageDown');
    await telao.expectSlide(n, room);
  }
  // Images not fetched before the cut show as a titled block; saving them all is not done yet.
  const drawn = await telao.page
    .getByRole('img', { name: `Slide 5: ${room.titleOf(5)}`, exact: true })
    .count();
  test.info().annotations.push({
    type: 'offline image',
    description: `slide 5 had ${drawn ? 'its image' : 'no image'} while offline`,
  });
  await telao.page.keyboard.press('b');
  await telao.expectBlack(true);

  // The room is alive for everyone else and moves somewhere different.
  await remoto.next();
  await plateia.expectSlide(2, room);
  await telao.expectSlide(5, room);

  await network.restore();
  await Promise.all([plateia.expectSlide(5, room), remoto.expectSlide(5, room)]);
  await telao.expectSlide(5, room);
  await expect(telao.page.getByText('Reconectando')).toHaveCount(0);
  await expect(offlineWarning).toHaveCount(0);
  await expect(remoto.blackout).toHaveAttribute('aria-pressed', 'true');
  await telao.expectBlack(true);

  // And the keys still reach the room.
  await telao.page.keyboard.press('b');
  await telao.expectBlack(false);
  await telao.page.keyboard.press('ArrowRight');
  await Promise.all([plateia.expectSlide(6, room), remoto.expectSlide(6, room)]);

  expectNoPageErrors(telao, remoto, plateia);
  await Promise.all([telao.close(), remoto.close(), plateia.close()]);
});

test('ending from the remote shows the links of the talk, also after a reload', async ({
  browser,
  request,
}) => {
  const room = await openTestRoom(request);
  const { telao, remoto, plateia } = await joinTalk(browser, room);
  for (let n = 2; n <= 3; n += 1) {
    await remoto.next();
    await plateia.expectSlide(n, room);
  }

  // Giving up at the confirmation leaves the room on.
  await remoto.openOptions();
  await remoto.page.getByRole('button', { name: 'Encerrar sala' }).click();
  const dialog = remoto.page.getByRole('dialog', { name: 'Encerrar a sala?' });
  await expect(dialog).toBeVisible();
  await expect(plateia.linksTitle).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Fechar' }).click();
  await expect(remoto.page.getByRole('dialog')).toHaveCount(0);
  await remoto.next();
  await plateia.expectSlide(4, room);

  await remoto.end();
  await expect(telao.page.getByRole('heading', { name: 'Obrigado por acompanhar' })).toBeVisible();
  await plateia.expectLinksPage(room, 4);

  await plateia.page.reload();
  await plateia.expectLinksPage(room, 4);
  const late = await Plateia.open(browser);
  await late.page.goto(`/j/${room.code}`);
  await late.expectLinksPage(room, 4);

  await telao.page.reload();
  await expect(telao.page.getByRole('heading', { name: 'Obrigado por acompanhar' })).toBeVisible();
  await remoto.page.reload();
  await expect(remoto.page.getByRole('heading', { name: 'Sala encerrada' })).toBeVisible();

  expectNoPageErrors(telao, remoto, plateia, late);
  await Promise.all([telao.close(), remoto.close(), plateia.close(), late.close()]);
});

/*
 * The sockets are closed by the router before they open, which is what a proxy that blocks
 * WebSockets looks like to the page. A socket that opened first would reset the count of
 * failures and never reach the fallback.
 */
test('audience without WebSocket falls back to HTTP and its vote reaches the wall', async ({
  browser,
  request,
}) => {
  test.setTimeout(150_000);
  const room = await openTestRoom(request);
  const telao = await Telao.open(browser);
  await telao.pair(room);
  const remoto = await Remoto.open(browser);
  await remoto.scan(room);
  const plateia = await Plateia.open(browser);
  const attempts = await blockWebSockets(plateia);
  await plateia.enter(room);
  await expect(
    plateia.page.getByText('Conexão limitada. A tela atualiza a cada 20 segundos.'),
  ).toBeVisible();
  expect(attempts()).toBeGreaterThanOrEqual(3);

  // The fallback reads the room every 20 s.
  const nextRead = 25_000;
  await remoto.next();
  await plateia.expectSlide(2, room, nextRead);
  await remoto.tap(remoto.poll);
  await expect(plateia.option('Concordo')).toBeVisible({ timeout: nextRead });

  const posted = plateia.page.waitForResponse((response) =>
    response.url().endsWith(`/api/j/${room.code}/vote`),
  );
  await plateia.option('Concordo').click();
  expect((await posted).status()).toBe(204);
  await telao.expectScore(1, 0);
  await plateia.expectScore(1, 0);
  await expect(plateia.option('Concordo')).toHaveAttribute('aria-pressed', 'true');

  await plateia.option('Discordo').click();
  await telao.expectScore(0, 1);
  await plateia.expectScore(0, 1);

  expectNoPageErrors(telao, remoto, plateia);
  await Promise.all([telao.close(), remoto.close(), plateia.close()]);
});

test('votes can change, match everywhere and are not counted twice after a reload', async ({
  browser,
  request,
}) => {
  const room = await openTestRoom(request);
  const { telao, remoto, plateia: first } = await joinTalk(browser, room);
  const second = await Plateia.open(browser);
  await second.enter(room);

  const scores = async (up: number, down: number) => {
    await Promise.all([
      telao.expectScore(up, down),
      expect(remoto.poll).toContainText(`${up} a ${down}`),
      first.expectScore(up, down),
      second.expectScore(up, down),
    ]);
  };

  await remoto.tap(remoto.poll);
  await expect(remoto.poll).toHaveAttribute('aria-pressed', 'true');
  await scores(0, 0);
  await first.option('Concordo').click();
  await second.option('Concordo').click();
  await scores(2, 0);
  await second.option('Discordo').click();
  await scores(1, 1);
  await expect(second.option('Discordo')).toHaveAttribute('aria-pressed', 'true');
  await expect(second.option('Concordo')).toHaveAttribute('aria-pressed', 'false');

  await second.page.reload();
  await expect(second.option('Discordo')).toHaveAttribute('aria-pressed', 'true');
  await scores(1, 1);
  // The same choice again, then the other one: a second count would show as three votes.
  await second.option('Discordo').click();
  await second.option('Concordo').click();
  await scores(2, 0);

  // Another tab of the same phone is the same voter.
  const tab = await first.context.newPage();
  await tab.goto(`/j/${room.code}`);
  await expect(tab.getByRole('button', { name: /^Concordo/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await tab.getByRole('button', { name: /^Discordo/ }).click();
  await scores(1, 1);

  // Closing brings the slide back; opening again starts from zero.
  await remoto.tap(remoto.poll);
  await first.expectSlide(1, room);
  await expect(telao.score('Concordo')).toHaveCount(0);
  await remoto.tap(remoto.poll);
  await scores(0, 0);
  await expect(first.option('Concordo')).toHaveAttribute('aria-pressed', 'false');
  await expect(first.option('Discordo')).toHaveAttribute('aria-pressed', 'false');

  expectNoPageErrors(telao, remoto, first, second);
  await Promise.all([telao.close(), remoto.close(), first.close(), second.close()]);
});

test('a code that does not exist and a room that is over say so', async ({ browser, request }) => {
  const plateia = await Plateia.open(browser);
  for (const code of ['ZZZZ', 'O0O0']) {
    await plateia.page.goto(`/j/${code}`);
    await expect(
      plateia.page.getByRole('heading', { level: 1, name: 'Sala não encontrada' }),
    ).toBeVisible();
    await expect(
      plateia.page.getByText('Não achamos essa sala. Confira o código no telão.'),
    ).toBeVisible();
    await expect(plateia.page.getByRole('link', { name: 'Digitar outro código' })).toBeVisible();
  }

  const telao = await Telao.open(browser);
  const typeAt = async (code: string, pin: string) => {
    await telao.page.goto('/screen');
    await telao.page.getByLabel('Código da sala').fill(code);
    await telao.page.getByLabel('PIN do telão').fill(pin);
    await telao.page.getByRole('button', { name: 'Abrir telão' }).click();
  };
  await typeAt('ZZZZ', '123456');
  await expect(telao.page.getByRole('alert')).toContainText('Não achamos essa sala');
  await telao.page.goto('/screen/ZZZZ');
  await expect(telao.page.getByRole('heading', { name: 'Sala não encontrada' })).toBeVisible();

  const remoto = await Remoto.open(browser);
  await remoto.page.goto('/remote/ZZZZ#nao-vale');
  await expect(remoto.page.getByRole('heading', { name: 'Não deu para parear' })).toBeVisible();

  const room = await openTestRoom(request);
  const presenter = await Remoto.open(browser);
  await presenter.scan(room);
  await presenter.end();

  await plateia.page.goto(`/j/${room.code}`);
  await expect(plateia.linksTitle).toBeVisible();
  // Ended on the first slide: the links of later slides were never released.
  await expect(plateia.page.getByText('Esta palestra não teve links.')).toBeVisible();

  await typeAt(room.code, room.screenPin);
  await expect(telao.page.getByRole('alert')).toBeVisible();
  await expect(telao.page).toHaveURL(/\/screen$/);

  await remoto.page.goto(room.remoteUrl);
  await expect(remoto.page.getByRole('heading', { level: 1 })).toHaveText(
    /Não deu para parear|Sala encerrada/,
  );

  expectNoPageErrors(plateia, telao, remoto, presenter);
  await Promise.all([plateia.close(), telao.close(), remoto.close(), presenter.close()]);
});

test('the accents of the call on the big screen are not cut off', async ({ browser, request }) => {
  const room = await openTestRoom(request);
  const telao = await Telao.open(browser);
  await telao.pair(room);
  const call = telao.page.getByText('Aponte a câmera e acompanhe no seu celular');
  await expect(call).toBeVisible();

  // Where the ink of the accented capital starts on the first line, against where the box cuts.
  const ink = await call.evaluate(async (text) => {
    await document.fonts.ready;
    const style = getComputedStyle(text);
    const ctx = document.createElement('canvas').getContext('2d');
    if (!ctx) throw new Error('no 2d context');
    ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const glyph = ctx.measureText('Â');
    const ascent = glyph.fontBoundingBoxAscent;
    const content = ascent + glyph.fontBoundingBoxDescent;
    const line = text.getBoundingClientRect().top + parseFloat(style.paddingTop);
    const baseline = line + (parseFloat(style.lineHeight) - content) / 2 + ascent;
    let box = text.parentElement;
    while (box && getComputedStyle(box).overflow === 'visible') box = box.parentElement;
    return {
      top: baseline - glyph.actualBoundingBoxAscent,
      cutAt: box ? box.getBoundingClientRect().top : 0,
    };
  });
  expect(ink.top, `the accent starts at y=${ink.top.toFixed(1)}`).toBeGreaterThanOrEqual(
    ink.cutAt - 0.5,
  );
  await telao.close();
});

test('[S7] audience and remote: join, follow, vote, react, links and reconnect @webkit', async ({
  browser,
  request,
}) => {
  const room = await openTestRoom(request);
  const telao = await Telao.open(browser);
  await telao.pair(room);
  const remoto = await Remoto.open(browser);
  await remoto.scan(room);
  const plateia = await Plateia.open(browser);
  const network = await cuttableNetwork(plateia);
  await plateia.context.route('https://example.org/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>exemplo</title>' }),
  );
  await plateia.enter(room);
  await plateia.expectSlideImage(1, room.titleOf(1));
  await expect(remoto.page.getByText('1 na sala')).toBeVisible();

  for (let n = 2; n <= 3; n += 1) {
    await remoto.next();
    await plateia.expectSlide(n, room);
    await plateia.expectSlideImage(n, room.titleOf(n));
    await telao.expectSlide(n, room);
  }
  await remoto.previous();
  await plateia.expectSlide(2, room);

  await plateia.react('Palmas');
  await expect(plateia.page.getByText('Enviado')).toBeVisible();
  await expect(remoto.page.getByText('1 reação nos últimos 10 s')).toBeVisible();

  await remoto.tap(remoto.poll);
  await plateia.option('Concordo').click();
  await telao.expectScore(1, 0);
  await plateia.option('Discordo').click();
  await expect(plateia.option('Discordo')).toHaveAttribute('aria-pressed', 'true');
  await telao.expectScore(0, 1);
  await expect(remoto.poll).toContainText('0 a 1');
  await remoto.tap(remoto.poll);
  await plateia.expectSlide(2, room);

  const popup = plateia.page.waitForEvent('popup');
  await plateia.page.getByRole('link', { name: /Guia de arborização/ }).click();
  await (await popup).close();

  // The network drops, the talk goes on, and the phone comes back to where it is.
  await network.cut();
  await expect(plateia.page.getByText('Sem conexão. Tentando de novo…')).toBeVisible();
  await expect(remoto.page.getByText('0 na sala')).toBeVisible();
  await remoto.next();
  await telao.expectSlide(3, room);
  await plateia.expectSlide(2, room);
  await network.restore();
  await plateia.expectSlide(3, room);
  await expect(plateia.page.getByText('Sem conexão. Tentando de novo…')).toHaveCount(0);
  await expect(remoto.page.getByText('1 na sala')).toBeVisible();

  await remoto.end();
  await plateia.expectLinksPage(room, 3);
  await expect
    .poll(async () => {
      const report = await request.get(`/api/rooms/${room.id}/report`, {
        headers: { authorization: `Bearer ${room.owner.token}` },
      });
      return ((await report.json()) as { summary: unknown }).summary;
    })
    .toMatchObject({
      reactionsTotal: 1,
      polls: [{ slide: 2, up: 0, down: 1 }],
      topLinks: [{ label: 'Guia de arborização', clicks: 1 }],
    });

  expectNoPageErrors(telao, remoto, plateia);
  await Promise.all([telao.close(), remoto.close(), plateia.close()]);
});

/** Text of a button that goes past the button or the window, and buttons out of the window. */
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
      if (outside(box, view, 0.5)) found.push(`"${name}" leaves the window`);
      const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent?.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const rect of range.getClientRects()) {
          // Two pixels for the line box of a fallback font, which is not ink.
          if (outside(rect, box, 2)) {
            found.push(
              `"${node.textContent.trim()}" spills out of "${name}" (${Math.round(rect.width)}x${Math.round(rect.height)} in ${Math.round(box.width)}x${Math.round(box.height)})`,
            );
          }
        }
      }
    }
    return found;
  });
}

test('[S5] [S7] remote without the web font keeps every word inside its button @webkit', async ({
  browser,
  request,
}) => {
  const room = await openTestRoom(request, { slideTitles: SLIDE_TITLES.slice(0, 3) });
  const remoto = await Remoto.open(browser, { viewport: { width: 320, height: 568 } });
  let blocked = 0;
  await remoto.page.route('**/*.woff2', (route) => {
    blocked += 1;
    return route.abort();
  });
  await remoto.scan(room);
  expect(blocked, 'the fonts were asked for and refused').toBeGreaterThan(0);

  const check = async (state: string) => {
    for (const viewport of [
      { width: 320, height: 568 },
      { width: 390, height: 844 },
    ]) {
      await remoto.page.setViewportSize(viewport);
      // The large words are fitted again after a resize.
      await expect
        .soft(async () => expect(await spills(remoto.page)).toEqual([]))
        .toPass({ timeout: 3000 });
      const left = await spills(remoto.page);
      expect.soft(left, `${state} at ${viewport.width}x${viewport.height}`).toEqual([]);
    }
  };

  await check('first slide');
  await remoto.next();
  await remoto.expectSlide(2, room);
  for (const control of [remoto.blackout, remoto.poll, remoto.expandQr]) {
    await remoto.tap(control);
    await expect(control).toHaveAttribute('aria-pressed', 'true');
  }
  await remoto.tap(remoto.page.getByRole('button', { name: 'Pausar', exact: true }));
  await expect(remoto.page.getByRole('button', { name: 'Pausado' })).toBeVisible();
  await check('everything on');

  await remoto.openOptions();
  await check('options');
  await remoto.page.getByRole('button', { name: 'Encerrar sala' }).click();
  await check('confirmation');

  expectNoPageErrors(remoto);
  await remoto.close();
});

/** What makes a page slide sideways, or cuts words at its right or left edge. */
function sideways(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found: string[] = [];
    const root = document.scrollingElement ?? document.documentElement;
    if (root.scrollWidth > root.clientWidth) {
      found.push(`the page is ${root.scrollWidth} px wide in ${root.clientWidth} px`);
    }
    const hidden = (element: Element) => element.closest('.visualmente-oculto') !== null;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      const text = node.textContent?.trim();
      if (!parent || !text || hidden(parent) || !parent.checkVisibility()) continue;
      // A line cut on purpose, with an ellipsis, is not a layout fault.
      if (getComputedStyle(parent).textOverflow === 'ellipsis') continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const rect of range.getClientRects()) {
        if (rect.left < -1 || rect.right > root.clientWidth + 1) {
          found.push(`"${text.slice(0, 40)}" goes to x=${Math.round(rect.right)}`);
          break;
        }
      }
    }
    return found;
  });
}

test('[S4] nothing scrolls sideways at 360, 390, 768, 1280 and 1920', async ({
  browser,
  request,
}) => {
  const viewports = [
    { width: 360, height: 640 },
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
    { width: 1280, height: 720 },
    { width: 1920, height: 1080 },
  ];
  // Long words and addresses, which are what usually push a layout out.
  const room = await openTestRoom(request, {
    title: 'Reurbanização participativa dos fundos de vale',
    author: 'Maria Exemplo de Albuquerque Vasconcelos',
    slideTitles: ['Intersetorialidade', 'Macrodrenagem e desassoreamento', 'Fim'],
    links: [
      {
        id: 'longo',
        slide: 1,
        label: 'https://example.org/relatorio-completo-da-oficina-de-fundos-de-vale-2026.pdf',
        url: 'https://example.org/relatorio-completo-da-oficina-de-fundos-de-vale-2026.pdf',
      },
    ],
  });

  const check = async (page: Page, state: string) => {
    const before = page.viewportSize();
    for (const viewport of viewports) {
      await page.setViewportSize(viewport);
      await expect
        .soft(async () => expect(await sideways(page)).toEqual([]))
        .toPass({ timeout: 2000 });
      expect.soft(await sideways(page), `${state} at ${viewport.width}`).toEqual([]);
    }
    if (before) await page.setViewportSize(before);
  };

  const telao = await Telao.open(browser);
  await telao.page.goto('/screen');
  await expect(telao.page.getByRole('button', { name: 'Abrir telão' })).toBeVisible();
  await check(telao.page, 'screen pairing');
  await telao.pair(room);
  await check(telao.page, 'screen opening slide');

  const remoto = await Remoto.open(browser);
  await remoto.scan(room);
  await check(remoto.page, 'remote');

  const plateia = await Plateia.open(browser);
  await plateia.enter(room);
  await check(plateia.page, 'audience live');

  await remoto.next();
  await telao.expectSlide(2, room);
  await check(telao.page, 'screen common slide');

  await remoto.tap(remoto.poll);
  await expect(plateia.option('Concordo')).toBeVisible();
  await check(plateia.page, 'audience poll');
  await check(telao.page, 'screen poll');
  await check(remoto.page, 'remote poll');

  await remoto.end();
  await expect(plateia.linksTitle).toBeVisible();
  await check(plateia.page, 'audience links');
  await check(telao.page, 'screen ended');
  await check(remoto.page, 'remote ended');

  expectNoPageErrors(telao, remoto, plateia);
  await Promise.all([telao.close(), remoto.close(), plateia.close()]);
});

async function expectAccessible(page: Page, state: string): Promise<void> {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const grave = violations
    .filter((each) => each.impact === 'serious' || each.impact === 'critical')
    .map((each) => `${each.id}: ${each.nodes.map((node) => node.target.join(' ')).join(' | ')}`);
  expect.soft(grave, state).toEqual([]);
}

test('[S6] axe finds nothing serious or critical on the live screens', async ({
  browser,
  request,
}) => {
  const room = await openTestRoom(request);
  const telao = await Telao.open(browser);
  await telao.page.goto('/screen');
  await expect(telao.page.getByRole('button', { name: 'Abrir telão' })).toBeVisible();
  await expectAccessible(telao.page, 'screen pairing');
  await telao.pair(room);
  await expectAccessible(telao.page, 'screen opening slide');
  const remoto = await Remoto.open(browser);
  await remoto.scan(room);
  await expectAccessible(remoto.page, 'remote');
  const plateia = await Plateia.open(browser);
  await plateia.enter(room);
  await plateia.expectSlideImage(1, room.titleOf(1));
  await expectAccessible(plateia.page, 'audience live');

  await remoto.next();
  await telao.expectSlide(2, room);
  await plateia.expectSlide(2, room);
  await expectAccessible(telao.page, 'screen common slide');
  await expectAccessible(plateia.page, 'audience with links');

  await remoto.tap(remoto.blackout);
  await telao.expectBlack(true);
  await expectAccessible(telao.page, 'screen black');
  await plateia.expectBlack(true);
  await expectAccessible(plateia.page, 'audience with black screen');
  await expectAccessible(remoto.page, 'remote with black screen');
  await remoto.tap(remoto.blackout);
  await remoto.tap(remoto.expandQr);
  await expect.poll(() => telao.largestQr()).toBeGreaterThan(560);
  await expectAccessible(telao.page, 'screen large QR');
  await remoto.tap(remoto.expandQr);

  await remoto.tap(remoto.poll);
  await plateia.option('Concordo').click();
  await telao.expectScore(1, 0);
  await plateia.expectScore(1, 0);
  await expectAccessible(telao.page, 'screen poll');
  await expectAccessible(plateia.page, 'audience voted');
  await expectAccessible(remoto.page, 'remote poll');

  await remoto.openOptions();
  await expectAccessible(remoto.page, 'remote options');
  await remoto.page.getByRole('button', { name: 'Encerrar sala' }).click();
  await expectAccessible(remoto.page, 'remote confirmation');
  await remoto.page.getByRole('button', { name: 'Sim, encerrar agora' }).click();

  await expect(plateia.linksTitle).toBeVisible();
  await expect(remoto.page.getByRole('heading', { name: 'Sala encerrada' })).toBeVisible();
  await expectAccessible(plateia.page, 'audience links');
  await expectAccessible(telao.page, 'screen ended');
  await expectAccessible(remoto.page, 'remote ended');

  await plateia.page.goto('/j/ZZZZ');
  await expect(plateia.page.getByRole('heading', { level: 1 })).toHaveText('Sala não encontrada');
  await expectAccessible(plateia.page, 'audience room not found');

  expectNoPageErrors(telao, remoto, plateia);
  await Promise.all([telao.close(), remoto.close(), plateia.close()]);
});

/** Sends every WebSocket of the page away with a close code of the room. */
async function turnAway(screen: Plateia, code: number): Promise<void> {
  await screen.page.routeWebSocket(/\/ws\//, (socket) => void socket.close({ code }));
}

for (const theme of ['ultravioleta', 'escura'] as const) {
  test(`[S6] axe finds nothing serious on the waiting and refusal screens, theme ${theme}`, async ({
    browser,
    request,
  }) => {
    const room = await openTestRoom(request, { theme });
    const opened: { close(): Promise<void>; errors: string[] }[] = [];
    const phone = async () => {
      const each = await Plateia.open(browser);
      opened.push(each);
      return each;
    };
    const check = (page: Page, state: string) => expectAccessible(page, `${theme}: ${state}`);
    const heading = (page: Page, name: string | RegExp) =>
      expect(page.getByRole('heading', { level: 1, name })).toBeVisible();

    const telao = await Telao.open(browser);
    opened.push(telao);
    await telao.pair(room);
    const remoto = await Remoto.open(browser);
    opened.push(remoto);
    await remoto.scan(room);
    await remoto.next();
    await remoto.next();
    await telao.expectSlide(3, room);

    // The network goes away under a phone that was following.
    const cut = await phone();
    const network = await cuttableNetwork(cut);
    await cut.page.goto(`/j/${room.code}`);
    await cut.expectSlide(3, room);
    await network.cut();
    await expect(cut.page.getByText('Sem conexão. Tentando de novo…')).toBeVisible();
    await expect(cut.page.locator('html')).toHaveAttribute('data-theme', theme);
    await check(cut.page, 'audience reconnecting');
    await network.restore();

    const full = await phone();
    await turnAway(full, 4003);
    await full.page.goto(`/j/${room.code}`);
    await heading(full.page, 'Sala cheia');
    await expect(full.page.getByRole('link', { name: /Guia de arborização/ })).toBeVisible();
    await expect(full.page.locator('html')).toHaveAttribute('data-theme', theme);
    await check(full.page, 'audience full room');

    const slow = await phone();
    await blockWebSockets(slow);
    await slow.page.goto(`/j/${room.code}`);
    await expect(slow.page.getByText('Conexão limitada.', { exact: false })).toBeVisible({
      timeout: 20_000,
    });
    await check(slow.page, 'audience over HTTP');

    // Screens without a room have no theme of the talk: once is enough.
    if (theme === 'ultravioleta') {
      const gone = await phone();
      await turnAway(gone, 4004);
      await gone.page.route('**/api/j/*/state*', (route) =>
        route.fulfill({ status: 410, json: { error: { code: 'gone', message: 'gone' } } }),
      );
      await gone.page.goto(`/j/${room.code}`);
      await expect(gone.page.getByText('Esta palestra já saiu do ar.')).toBeVisible();
      await check(gone.page, 'audience talk gone');

      const stranger = await Remoto.open(browser);
      opened.push(stranger);
      await stranger.page.goto(`/remote/${room.code}`);
      await heading(stranger.page, /.+/);
      await expect(stranger.forward).toHaveCount(0);
      await check(stranger.page, 'remote not paired');

      const missing = await Telao.open(browser);
      opened.push(missing);
      await missing.page.goto('/screen/ZZZZ');
      await heading(missing.page, 'Sala não encontrada');
      await check(missing.page, 'screen of a room that does not exist');
    }

    // Another phone takes over as the remote.
    const paired = await request.post(`/api/rooms/${room.id}/pair`, {
      headers: { authorization: `Bearer ${room.owner.token}` },
      data: { kind: 'remote' },
    });
    const { url } = (await paired.json()) as { url: string };
    const second = await Remoto.open(browser);
    opened.push(second);
    await second.page.goto(url);
    await expect(second.forward).toBeEnabled();
    await expect(remoto.forward).toHaveCount(0);
    await check(remoto.page, 'remote replaced');

    expect(opened.flatMap((each) => each.errors)).toEqual([]);
    await Promise.all(opened.map((each) => each.close()));
  });
}
