/*
 * The presenter's side of the product, on the real panel: account, PDF, links and notes, the
 * room and what comes out of it. What a test is not about is prepared through the API.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { makeLockedPdf, makeTestPdf } from '../../scripts/make-test-pdf.mjs';
import { shortDate } from '../../apps/web/src/lib/panel/format.ts';
import { qrPath } from '../../apps/web/src/lib/ui/qr.ts';
import type { ReportResponse } from '../../packages/protocol/src/api.ts';
import {
  api,
  apiJson,
  confirmEmail,
  documentStatus,
  invite,
  listDocuments,
  newEmail,
  newOwner,
  PASSWORD,
  signInToken,
  unconfirmEmail,
  type Owner,
} from './support/account.ts';
import { closeImageBrowser } from './support/images.ts';
import { Plateia, Remoto, Telao } from './support/pages.ts';
import { focusRing, layoutProblems, Painel, pdfFile, tabTo } from './support/panel.ts';
import { LINKS, openTestRoom, prepareDeck, SLIDE_TITLES, type TestRoom } from './support/room.ts';

const QR_LABEL = 'QR privado para usar o celular como controle';
const PDF_TITLE = 'Arborização urbana';
/** The titles of the generated PDF: every tenth page has no text at all. */
const PDF_SLIDES = [
  'Arborização urbana',
  'Escolha das espécies',
  'Cuidados no primeiro ano',
  'Sombra e temperatura',
  'Calçadas e raízes',
  'Participação dos moradores',
  'Plano de rega',
  'Mapa das mudas',
];
const pdfTitleOf = (n: number) => (n % 10 === 0 ? `Slide ${n}` : (PDF_SLIDES[(n - 1) % 8] ?? ''));

test.afterAll(closeImageBrowser);

/** Requests of the page to the API, as "METHOD /path". */
function apiCalls(page: Page): string[] {
  const calls: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith('/api/')) calls.push(`${request.method()} ${pathname}`);
  });
  return calls;
}

/** The room of the screen "room ready", as somebody reading that screen knows it. */
async function roomOnScreen(
  painel: Painel,
  remoteAddresses: string[],
  deck: { title: string; total: number; titleOf(n: number): string },
  owner: Owner,
): Promise<TestRoom> {
  const { page } = painel;
  await expect(page).toHaveURL(/\/app\/s\/[^/]+$/);
  const audience = await painel.audiencePath();
  const code = audience.split('/').at(-1) ?? '';
  expect(code).toMatch(/^[A-Z0-9]{4}$/);
  await expect(page.getByText(code, { exact: true })).toBeVisible();
  const screenPin = await painel.pin();

  // The message is written with the public address of the room, and nothing else of it.
  const share = await page.getByRole('link', { name: 'Mandar no WhatsApp' }).getAttribute('href');
  const message = new URL(share ?? '').searchParams.get('text');
  const address = new URL(audience, page.url()).href;
  expect(message).toBe(`Acompanhe “${deck.title}” ao vivo pelo celular: ${address}`);

  // The QR on the glass holds the address that the server gave to this page.
  const drawn = page.getByRole('img', { name: QR_LABEL }).locator('path');
  await expect(drawn).toBeAttached();
  await expect.poll(() => remoteAddresses.length).toBeGreaterThan(0);
  const remoteUrl = remoteAddresses.at(-1) ?? '';
  expect(await drawn.getAttribute('d')).toBe(qrPath(remoteUrl).d);
  expect(new URL(remoteUrl).pathname).toBe(`/remote/${code}`);

  return {
    id: page.url().split('/').at(-1) ?? '',
    owner,
    code,
    audienceUrl: audience,
    screenPin,
    remoteUrl,
    title: deck.title,
    total: deck.total,
    links: [],
    titleOf: (n) => deck.titleOf(n),
  };
}

const figure = (page: Page, label: string): Locator =>
  page.locator('dl > div').filter({ hasText: label }).getByRole('definition');

/** What the presenter writes for two of the slides, and nobody else may ever receive. */
const TALK_NOTES: Record<number, string> = {
  1: 'Lembrar de agradecer à Associação Fictícia.',
  6: 'Contar o caso da rua sem sombra.',
};
const LINK_DAYS = 7 * 24 * 60 * 60 * 1000;

test('[S1] full talk: new account, 40-page PDF, links, room, three devices and the summary', async ({
  browser,
  request,
}) => {
  test.setTimeout(240_000);
  const started = Date.now();
  const email = newEmail();
  // The one step outside the site: the owner of the service lets this address in.
  await invite(request, email);

  const painel = await Painel.open(browser);
  const { page } = painel;
  const remoteAddresses = painel.remoteAddresses();

  await test.step('a new presenter creates the account and confirms the e-mail', async () => {
    await page.goto('/');
    await page.getByRole('link', { name: 'Criar apresentação' }).first().click();
    await expect(painel.heading('Entre para criar suas apresentações')).toBeVisible();
    await painel.button('Criar conta').click();
    await expect(painel.heading('Crie sua conta')).toBeVisible();
    await painel.field('Nome').fill('Marina Exemplo');
    await painel.fillCredentials(email, PASSWORD);
    await painel.field('Repita a senha').fill(PASSWORD);
    await painel.button('Criar conta').click();
    await expect(painel.heading('Confirme seu e-mail')).toBeVisible();
    await confirmEmail(request, email);
    await painel.button('Já confirmei').click();
    await expect(painel.heading('Minhas apresentações')).toBeVisible();
    await expect(page.getByText('0 de 10 espaços usados')).toBeVisible();
  });

  let chosenAt = 0;
  let editorAt = 0;
  await test.step('a PDF of 40 pages is read and sent, with a bar that only goes forward', async () => {
    const pdf = pdfFile(`${PDF_TITLE}.pdf`, await makeTestPdf({ pages: 40 }));
    // Every value the progress bar takes, to see that it moves and never goes back.
    await page.evaluate(() => {
      const seen: number[] = [];
      Object.assign(window, { progressSeen: seen });
      new MutationObserver(() => {
        const bar = document.querySelector('progress');
        if (bar && seen.at(-1) !== bar.value) seen.push(bar.value);
      }).observe(document, { subtree: true, childList: true, attributes: true });
    });
    chosenAt = Date.now();
    await painel.choose(painel.button('Escolher arquivo'), pdf);
    await expect(page.getByRole('progressbar')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Enviando sua apresentação' })).toBeVisible();
    const bar = await page.evaluateHandle(
      () => (window as unknown as { progressSeen: number[] }).progressSeen,
    );

    await painel.decidePhoneLater(90_000);
    editorAt = Date.now();
    const values = await bar.jsonValue();
    expect(values.length).toBeGreaterThan(5);
    expect(values, 'the bar never goes back').toEqual([...values].sort((a, b) => a - b));
    await expect(page.getByText('40 slides prontos')).toBeVisible();
  });

  await test.step('the links are reviewed and two notes written', async () => {
    // 36 written links, 12 on shapes, 10 addresses in the text and one "www".
    await expect(page.getByText('59 de 59 links ligados')).toBeVisible();
    await expect(page.getByText('Atalho recusado')).toHaveCount(0);
    await expect(page.getByText('Área restrita')).toHaveCount(0);
    // The switch is drawn by its label: clicking it is what a person does.
    await page
      .getByRole('switch', { name: 'Mostrar o link Guia de plantio' })
      .first()
      .locator('..')
      .click();
    await expect(page.getByText('58 de 59 links ligados')).toBeVisible();
    await painel.button('Editar o link Guia de plantio').nth(1).click();
    const form = page.getByRole('dialog');
    await form.getByLabel('Rótulo', { exact: true }).fill('Guia das árvores');
    await form.getByRole('button', { name: 'Guardar link' }).click();
    await painel.button('Adicionar link').click();
    await form.getByLabel('Endereço', { exact: true }).fill('example.net/cartilha');
    await form.getByLabel('Rótulo', { exact: true }).fill('Cartilha da rua');
    await form.getByLabel('Slide', { exact: true }).selectOption('3');
    await form.getByRole('button', { name: 'Guardar link' }).click();
    await expect(page.getByText('59 de 60 links ligados')).toBeVisible();
    await expect(page.getByText('Alterações não salvas')).toBeVisible();

    await page.getByRole('tab', { name: 'Notas' }).click();
    for (const [n, note] of Object.entries(TALK_NOTES)) {
      await painel.field(`Nota do slide ${n}`).fill(note);
    }
  });

  let roomAt = 0;
  const room =
    await test.step('the room is ready, with a code, a PIN and a private QR', async () => {
      await painel.button('Salvar e continuar').click();
      await expect(painel.heading('Sala pronta. Falta conectar o telão.')).toBeVisible();
      roomAt = Date.now();
      return roomOnScreen(
        painel,
        remoteAddresses,
        { title: PDF_TITLE, total: 40, titleOf: pdfTitleOf },
        { uid: '', email, password: PASSWORD, token: '' },
      );
    });

  const telao = await Telao.open(browser);
  const remoto = await Remoto.open(browser);
  const plateia = await Plateia.open(browser);
  const segunda = await Plateia.open(browser);
  const terceira = await Plateia.open(browser);
  const phones = [plateia, segunda, terceira];
  const everyScreen = (n: number) =>
    Promise.all([telao, remoto, ...phones].map((each) => each.expectSlide(n, room)));

  // Everything that reaches the wall and the audience, to look for the notes in it.
  const heard: string[] = [];
  for (const screen of [telao, ...phones]) {
    screen.page.on('websocket', (socket) =>
      socket.on('framereceived', ({ payload }) => heard.push(payload.toString())),
    );
    screen.page.on('response', (response) => {
      if (!response.url().includes('/api/j/')) return;
      void response.text().then(
        (body) => heard.push(body),
        () => {},
      );
    });
  }

  await test.step('the big screen, the phone of the presenter and three phones join', async () => {
    await telao.pair(room);
    await expect(painel.region('Telão').getByText('O telão está conectado.')).toBeVisible();
    await remoto.scan(room);
    await expect(painel.heading('Tudo conectado.')).toBeVisible();
    await expect(
      painel.region('Seu celular - Controlar Apresentação').getByText('conectado', { exact: true }),
    ).toBeVisible();
    for (const phone of phones) {
      await phone.context.route(/^https:\/\/example\.(com|net)\//, (route) =>
        route.fulfill({ contentType: 'text/html', body: '<title>exemplo</title>' }),
      );
      await phone.enter(room);
    }
    await expect(remoto.page.getByText('3 na sala')).toBeVisible();
    await expect(remoto.page.getByText(TALK_NOTES[1] ?? '')).toBeVisible();
  });

  const released = (phone: Plateia, pagina: number) =>
    phone.page.locator(`a[href="https://example.com/guia?pagina=${pagina}"]`);

  await test.step('the slides follow the remote, and a link comes only with its slide', async () => {
    for (let n = 2; n <= 5; n += 1) {
      await remoto.next();
      await everyScreen(n);
    }
    await plateia.expectSlideImage(5, room.titleOf(5));
    await telao.expectSlideImage(5, room.titleOf(5));
    // The reviewed list is the one that arrives: renamed, added and switched off.
    await expect(plateia.page.getByRole('link', { name: /Cartilha da rua/ }).first()).toBeVisible();
    for (const phone of phones) {
      await expect(released(phone, 5)).toBeVisible();
      await expect(released(phone, 1)).toHaveCount(0);
      await expect(released(phone, 6)).toHaveCount(0);
    }
    await remoto.next();
    await everyScreen(6);
    for (const phone of phones) await expect(released(phone, 6)).toBeVisible();
  });

  await test.step('links are opened on two of the three phones', async () => {
    const open = async (phone: Plateia, label: RegExp) => {
      const opened = phone.page.waitForEvent('popup');
      await phone.page.getByRole('link', { name: label }).first().click();
      await (await opened).close();
    };
    await open(plateia, /Guia das árvores/);
    // Twice from the same phone counts once.
    await open(plateia, /Guia das árvores/);
    await open(plateia, /Cartilha da rua/);
    await open(segunda, /Guia das árvores/);
  });

  await test.step('five reactions climb the wall and are counted on the remote', async () => {
    const climbed = await telao.watchReactions();
    for (let i = 0; i < 3; i += 1) await plateia.react('Palmas');
    await segunda.react('Amei');
    await segunda.react('Boa ideia');
    await expect.poll(climbed).toEqual({ clap: 3, heart: 1, idea: 1 });
    await expect(remoto.page.getByText('5 reações nos últimos 10 s')).toBeVisible();
  });

  await test.step('a vote opened on the remote, changed, shows the same score everywhere', async () => {
    const score = (up: number, down: number) =>
      Promise.all([
        telao.expectScore(up, down),
        expect(remoto.poll).toContainText(`${up} a ${down}`),
        ...phones.map((phone) => phone.expectScore(up, down)),
      ]);
    await remoto.tap(remoto.poll);
    await score(0, 0);
    await plateia.option('Concordo').click();
    await segunda.option('Discordo').click();
    await terceira.option('Concordo').click();
    await score(2, 1);
    await terceira.option('Discordo').click();
    await score(1, 2);
    await expect(terceira.option('Discordo')).toHaveAttribute('aria-pressed', 'true');
    await expect(terceira.option('Concordo')).toHaveAttribute('aria-pressed', 'false');
    await remoto.tap(remoto.poll);
    await everyScreen(6);
    await expect(telao.score('Concordo')).toHaveCount(0);
  });

  await test.step('the laser of the remote shows at its place on the wall', async () => {
    await remoto.page.getByRole('button', { name: 'Ponteiro' }).click();
    const preview = remoto.page.getByRole('img', { name: `Slide 6: ${room.titleOf(6)}` });
    await telao.expectSlideImage(6, room.titleOf(6));
    const picture = await preview.boundingBox();
    if (!picture) throw new Error('no preview to point on');
    await remoto.page.mouse.move(
      picture.x + picture.width * 0.25,
      picture.y + picture.height * 0.75,
    );
    await remoto.page.mouse.down();
    // Opaque, and the blue of the laser.
    await expect.poll(() => telao.canvasPixel(0.25, 0.75)).toEqual([69, 196, 255, 255]);
    await remoto.page.mouse.up();
    await expect.poll(async () => (await telao.canvasPixel(0.25, 0.75))[3]).toBe(0);
    await remoto.page.getByRole('button', { name: 'Desligar' }).click();
  });

  await test.step('the notes are on the remote and nowhere else', async () => {
    await expect(remoto.page.getByText(TALK_NOTES[6] ?? '')).toBeVisible();
    // Asked without a device id, so that the question itself does not count as a phone.
    const fallback = await request.get(`/api/j/${room.code}/state`);
    expect(fallback.status()).toBe(200);
    const everything = [...heard, await fallback.text()].join('\n');
    // The recording is not empty: it holds the snapshots and the votes of this talk.
    expect(everything).toContain('"type":"snapshot"');
    expect(everything).toContain('"poll"');
    for (const note of Object.values(TALK_NOTES)) {
      expect(everything).not.toContain(note);
      for (const screen of [telao, ...phones]) {
        await expect(screen.page.getByText(note)).toHaveCount(0);
      }
    }
  });

  const resumo = await painel.context.newPage();
  let summaryMs = 0;
  let onItsOwnMs = 0;
  await test.step('the remote ends the room and the panel shows the summary', async () => {
    const endedAt = Date.now();
    await remoto.end();
    await resumo.goto(`/app/r/${room.id}`);
    const headline = '3 celulares acompanharam sua palestra';
    await expect(resumo.getByRole('heading', { level: 1, name: headline })).toBeVisible();
    summaryMs = Date.now() - endedAt;
    // The room screen that was left open goes there by itself.
    await expect(painel.heading(headline)).toBeVisible();
    onItsOwnMs = Date.now() - endedAt;
    await expect(page).toHaveURL(new RegExp(`/app/r/${room.id}$`));
    await resumo.close();
  });

  await test.step('every number of the summary is the number of the talk', async () => {
    const token = await signInToken(request, email);
    const report = await apiJson<ReportResponse>(
      request,
      token,
      'GET',
      `/api/rooms/${room.id}/report`,
    );
    const endedAt = report.room.endedAt ?? 0;
    const minutes = report.summary?.durationMin ?? -1;
    expect(report.summary).toEqual({
      uniqueDevices: 3,
      peak: 3,
      openedLinkPct: 67,
      reactionsTotal: 5,
      reactionsByKind: { clap: 3, heart: 1, idea: 1 },
      polls: [{ slide: 6, up: 1, down: 2 }],
      topLinks: [
        { label: 'Guia das árvores', clicks: 2 },
        { label: 'Cartilha da rua', clicks: 1 },
      ],
      durationMin: minutes,
    });
    expect(minutes).toBe(Math.round((endedAt - report.room.createdAt) / 60_000));
    expect((report.room.linksUntil ?? 0) - endedAt).toBe(LINK_DAYS);

    await expect(figure(page, 'Pico ao mesmo tempo')).toHaveText('3');
    await expect(figure(page, 'Abriram ao menos um link')).toHaveText('67%');
    await expect(figure(page, 'Reações')).toHaveText('5');
    await expect(figure(page, 'Votação')).toContainText('1 a 2');
    const top = page.getByRole('region', { name: 'Links mais abertos' }).getByRole('listitem');
    await expect(top).toHaveText([/^\s*Guia das árvores\s*2\s*$/, /^\s*Cartilha da rua\s*1\s*$/]);
    const duration = minutes < 1 ? 'menos de 1\u00a0min' : `${minutes}\u00a0min`;
    await expect(
      page.getByText(`${PDF_TITLE} · ${shortDate(endedAt, 'pt-BR')} · ${duration}`),
    ).toBeVisible();
    await expect(
      page.getByText(`Links no ar até ${shortDate(report.room.linksUntil ?? 0, 'pt-BR')}`),
    ).toBeVisible();
  });

  await test.step('the links page stays after the end, only with what was shown', async () => {
    await expect(
      telao.page.getByRole('heading', { name: 'Obrigado por acompanhar' }),
    ).toBeVisible();
    await expect(remoto.page.getByRole('heading', { name: 'Sala encerrada' })).toBeVisible();
    const late = await Plateia.open(browser);
    await late.page.goto(`/j/${room.code}`);
    await plateia.page.reload();
    for (const phone of [...phones, late]) {
      await expect(phone.linksTitle).toBeVisible();
      await expect(phone.page.getByRole('link', { name: /Guia das árvores/ })).toBeVisible();
      await expect(phone.page.getByRole('link', { name: /Cartilha da rua/ })).toBeVisible();
      await expect(released(phone, 6)).toBeVisible();
      await expect(released(phone, 1)).toHaveCount(0);
      await expect(released(phone, 7)).toHaveCount(0);
    }
    expect(late.errors).toEqual([]);
    await late.close();

    await page.getByRole('link', { name: 'Minhas apresentações' }).click();
    await expect(
      page.getByText(new RegExp(`${PDF_TITLE}, .*, 3 celulares`), { exact: false }),
    ).toBeVisible();
  });

  const description =
    `login page to room ready ${roomAt - started} ms; PDF chosen to editor ` +
    `${editorAt - chosenAt} ms; PDF chosen to room ${roomAt - chosenAt} ms; ` +
    `end to summary ${summaryMs} ms; end to the room screen showing it ${onItsOwnMs} ms`;
  test.info().annotations.push({ type: 'timing', description });
  console.log(description);
  // A new presenter goes from sign-in to a room on air in under 5 minutes, and the summary
  // shows in under 5 seconds.
  expect(roomAt - started).toBeLessThan(5 * 60_000);
  expect(summaryMs).toBeLessThan(5000);
  expect(onItsOwnMs).toBeLessThan(5000);

  expect([painel, telao, remoto, ...phones].flatMap((each) => each.errors)).toEqual([]);
  await Promise.all([painel, telao, remoto, ...phones].map((each) => each.close()));
});

test('an interrupted upload goes on from where it stopped and sends only what is missing', async ({
  browser,
  request,
}) => {
  const owner = await newOwner(request);
  const painel = await Painel.open(browser);
  const { page } = painel;
  await painel.signIn(owner);

  let allowed = 7;
  const sent: string[] = [];
  await page.route('**/api/decks/*/slides/**', async (route) => {
    if (allowed <= 0) return route.abort('internetdisconnected');
    allowed -= 1;
    sent.push(new URL(route.request().url()).pathname);
    return route.continue();
  });
  const pdf = pdfFile('Rua sombreada.pdf', await makeTestPdf({ pages: 10 }));
  await painel.choose(painel.button('Escolher arquivo'), pdf);
  const stopped = page.getByRole('heading', { name: 'O envio parou' });
  await expect(stopped).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('alert')).toContainText('fora do ar');
  expect(sent).toHaveLength(7);

  // "Try again" in the same page: what went is not sent twice.
  allowed = 5;
  await painel.button('Tentar de novo').click();
  await expect.poll(() => sent.length).toBe(12);
  await expect(stopped).toBeVisible({ timeout: 30_000 });
  expect(new Set(sent).size).toBe(12);

  // The tab is closed and the same file chosen again.
  await page.unroute('**/api/decks/*/slides/**');
  await page.reload();
  const card = painel.card('Rua sombreada');
  await expect(card).toContainText('Envio incompleto: escolha o mesmo PDF para continuar');
  await expect(card.getByRole('button', { name: 'Abrir sala' })).toHaveCount(0);
  const resent: string[] = [];
  page.on('request', (each) => {
    const { pathname } = new URL(each.url());
    if (each.method() === 'PUT' && pathname.includes('/slides/')) resent.push(pathname);
  });
  await painel.choose(card.getByRole('button', { name: 'Escolher o PDF' }), pdf);
  await painel.decidePhoneLater();
  expect(resent).toHaveLength(8);
  expect(new Set([...sent, ...resent]).size, 'every image once').toBe(20);
  await expect(page.getByText('10 slides prontos')).toBeVisible();

  expect(painel.errors).toEqual([]);
  await painel.close();
});

test('a PDF with a password and a file that is not a PDF are refused before anything goes', async ({
  browser,
  request,
}) => {
  const owner = await newOwner(request);
  const painel = await Painel.open(browser);
  const { page } = painel;
  await painel.signIn(owner);
  const calls = apiCalls(page);

  const refused = async (file: ReturnType<typeof pdfFile>, reason: string) => {
    await painel.choose(painel.button('Escolher arquivo'), file);
    await expect(
      page.getByRole('heading', { name: 'Não dá para usar este arquivo' }),
    ).toBeVisible();
    await expect(page.getByRole('alert')).toContainText(reason);
    await painel.button('Fechar').click();
    await expect(page.getByRole('heading', { name: 'Não dá para usar este arquivo' })).toHaveCount(
      0,
    );
  };
  await refused(pdfFile('trancado.pdf', makeLockedPdf()), 'O PDF tem senha.');
  await refused(
    { name: 'anotacoes.pdf', mimeType: 'application/pdf', buffer: Buffer.from('só um texto') },
    'O arquivo não é um PDF.',
  );
  await refused(
    { name: 'foto.png', mimeType: 'image/png', buffer: Buffer.from('\x89PNG\r\n\x1a\n0000') },
    'O arquivo não é um PDF.',
  );
  await refused(
    pdfFile('quebrado.pdf', Buffer.from('%PDF-1.7\nnada que se leia')),
    'Não deu para ler o PDF.',
  );

  expect(calls.filter((call) => call.startsWith('POST /api/decks'))).toEqual([]);
  await expect(page.getByText('0 de 10 espaços usados')).toBeVisible();
  expect(painel.errors).toEqual([]);
  await painel.close();
});

test('ten presentations is the limit, and deleting one frees a space', async ({
  browser,
  request,
}) => {
  const owner = await newOwner(request);
  const others = Array.from({ length: 8 }, (_, i) => `Aula ${i + 1}`);
  for (const title of ['Sombra na escola', 'Praça de bolso', ...others]) {
    await prepareDeck(request, owner, { title, slideTitles: [title], links: [], notes: {} });
  }
  const eleventh = await api(request, owner, 'POST', '/api/decks', {
    data: { title: 'A décima primeira', slideCount: 1 },
  });
  expect(eleventh.status()).toBe(409);
  expect(await eleventh.json()).toMatchObject({ error: { code: 'deck_limit' } });

  const painel = await Painel.open(browser);
  const { page } = painel;
  await painel.signIn(owner);
  await expect(page.getByText('10 de 10 espaços usados')).toBeVisible();
  await expect(
    page.getByText('Você já usou os 10 espaços. Apague uma apresentação para enviar outra.'),
  ).toBeVisible();
  await expect(painel.button('Escolher arquivo')).toHaveCount(0);

  const card = painel.card('Praça de bolso');
  await card.getByRole('button', { name: 'Apagar', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Apagar apresentação?' });
  await expect(dialog).toContainText('“Praça de bolso” perde as imagens');
  await dialog.getByRole('button', { name: 'Fechar' }).click();
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: 'Apagar', exact: true }).click();
  await dialog.getByRole('button', { name: 'Apagar apresentação' }).click();
  await expect(card).toHaveCount(0);
  await expect(page.getByText('9 de 10 espaços usados')).toBeVisible();
  await expect(painel.button('Escolher arquivo')).toBeVisible();
  await expect(painel.card('Sombra na escola')).toBeVisible();

  expect(painel.errors).toEqual([]);
  await painel.close();
});

test('an account without invitation sees the waiting list and nothing is stored', async ({
  browser,
  request,
}) => {
  const email = newEmail();
  const painel = await Painel.open(browser);
  const { page } = painel;
  const calls = apiCalls(page);
  await painel.signUp('Pessoa de Fora', email, PASSWORD);
  await confirmEmail(request, email);
  await painel.button('Já confirmei').click();
  await expect(painel.heading('Você está na lista de espera')).toBeVisible();
  await expect(page.getByText('Nada foi criado por enquanto.')).toBeVisible();
  await expect(painel.button('Escolher arquivo')).toHaveCount(0);
  expect(calls.filter((call) => !call.startsWith('GET '))).toEqual([]);

  const outsider = await signInToken(request, email);
  for (const [path, data] of [
    ['/api/decks', { title: 'Nada', slideCount: 1 }],
    ['/api/rooms', { deckId: 'qualquer' }],
  ] as const) {
    const answer = await api(request, outsider, 'POST', path, { data });
    expect(answer.status(), path).toBe(403);
    expect(await answer.json()).toMatchObject({ error: { code: 'waitlist' } });
  }
  expect(await documentStatus(request, `users/${outsider.uid}`)).toBe(404);
  const users = await listDocuments(request, 'users');
  expect(users.filter((name) => name.endsWith(`/${outsider.uid}`))).toEqual([]);

  // The invitation arrives: the same page, asked again, lets the person in.
  await invite(request, email);
  await painel.button('Conferir de novo').click();
  await expect(painel.heading('Minhas apresentações')).toBeVisible();
  expect(await documentStatus(request, `users/${outsider.uid}`)).toBe(200);

  expect(painel.errors).toEqual([]);
  await painel.close();
});

test('without a confirmed e-mail no presentation is sent', async ({ browser, request }) => {
  const email = newEmail();
  await invite(request, email);
  const painel = await Painel.open(browser);
  const { page } = painel;
  const calls: string[] = [];
  page.on('request', (sent) => {
    if (sent.url().includes('/api/decks')) calls.push(sent.method());
  });
  await painel.signUp('Caio Exemplo', email, PASSWORD);
  await painel.button('Continuar e confirmar depois').click();
  await expect(
    page.getByText(
      'Falta confirmar o e-mail. Sem isso, não dá para subir apresentações nem abrir salas.',
    ),
  ).toBeVisible();
  await expect(page.getByText('Confirme o e-mail para escolher o arquivo.')).toBeVisible();
  await expect(painel.button('Escolher arquivo')).toHaveCount(0);

  // A file dropped on the page goes nowhere either.
  const pdf = pdfFile('Telhado verde.pdf', await makeTestPdf({ pages: 3 }));
  await page.evaluate((base64) => {
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([bytes], 'solto.pdf', { type: 'application/pdf' }));
    window.dispatchEvent(new DragEvent('drop', { dataTransfer, cancelable: true }));
  }, pdf.buffer.toString('base64'));
  await expect(painel.heading('Enviando sua apresentação')).toHaveCount(0);

  const unconfirmed = await signInToken(request, email);
  for (const [path, data] of [
    ['/api/decks', { title: 'Nada', slideCount: 1 }],
    ['/api/rooms', { deckId: 'qualquer' }],
  ] as const) {
    const answer = await api(request, unconfirmed, 'POST', path, { data });
    expect(answer.status(), path).toBe(403);
    expect(await answer.json()).toMatchObject({ error: { code: 'email_not_verified' } });
  }

  await painel.button('Já confirmei').click();
  await expect(page.getByText('Ainda não vimos a confirmação.')).toBeVisible();
  expect(new Set(calls)).toEqual(new Set(['GET']));
  await confirmEmail(request, email);
  await painel.button('Já confirmei').click();
  await expect(page.getByText('Falta confirmar o e-mail.')).toHaveCount(0);
  await painel.choose(painel.button('Escolher arquivo'), pdf);
  await painel.decidePhoneLater();
  await painel.button('Salvar e continuar').click();
  await expect(painel.heading('Sala pronta. Falta conectar o telão.')).toBeVisible();

  expect(painel.errors).toEqual([]);
  await painel.close();
});

test('a presentation from before the confirmation was asked for waits for it to open a room', async ({
  browser,
  request,
}) => {
  const owner = await newOwner(request);
  const deck = await prepareDeck(request, owner);
  await unconfirmEmail(request, owner);
  const painel = await Painel.open(browser);
  const { page } = painel;
  await painel.signIn(owner);

  await painel.card(deck.title).getByRole('button', { name: 'Abrir sala' }).click();
  const dialog = page.getByRole('dialog', { name: 'Confirme o e-mail para abrir a sala' });
  await expect(dialog).toContainText(owner.email);
  await dialog.getByRole('button', { name: 'Já confirmei' }).click();
  await expect(dialog).toContainText('Ainda não vimos a confirmação.');
  await dialog.getByRole('button', { name: 'Reenviar e-mail' }).click();
  await expect(dialog).toContainText('Enviamos outro link.');
  await confirmEmail(request, owner.email);
  await dialog.getByRole('button', { name: 'Já confirmei' }).click();
  await expect(painel.heading('Sala pronta. Falta conectar o telão.')).toBeVisible();

  expect(painel.errors).toEqual([]);
  await painel.close();
});

test('a wrong password says nothing about the account, and ?next= never leaves the site', async ({
  browser,
  request,
}) => {
  const owner = await newOwner(request);
  const painel = await Painel.open(browser);
  const { page } = painel;
  const hosts = new Set<string>();
  page.on('request', (each) => hosts.add(new URL(each.url()).hostname));

  await page.goto('/entrar?next=https%3A%2F%2Fexample.com%2Froubo');
  const neutral = 'E-mail ou senha não conferem.';
  for (const [email, password] of [
    [owner.email, 'senha-errada-mesmo'],
    [newEmail(), 'senha-errada-mesmo'],
  ] as const) {
    await painel.fillCredentials(email, password);
    await painel.button('Entrar').click();
    await expect(page.getByRole('alert')).toHaveText(neutral);
    await expect(page).toHaveURL(/\/entrar/);
    // A reload, so that the next alert is a new one.
    await page.reload();
  }
  await painel.button('Esqueci a senha').click();
  await painel.field('E-mail').fill(newEmail());
  await painel.button('Enviar link').click();
  await expect(page.getByText('Se houver conta com este e-mail, enviamos o link.')).toBeVisible();

  await page.goto('/entrar?next=https%3A%2F%2Fexample.com%2Froubo');
  await painel.fillCredentials(owner.email, owner.password);
  await painel.button('Entrar').click();
  await expect(painel.heading('Minhas apresentações')).toBeVisible();
  expect(new URL(page.url()).pathname).toBe('/app');

  const origin = new URL(page.url()).origin;
  // Signed in already, the sign-in page goes straight to `next`.
  for (const next of ['//example.com/x', '/\\example.com', 'javascript:alert(1)', '/entrar']) {
    await page.goto(`/entrar?next=${encodeURIComponent(next)}`);
    await expect(painel.heading('Minhas apresentações'), next).toBeVisible();
    expect(page.url(), next).toBe(`${origin}/app`);
  }
  await page.goto('/entrar?next=%2Fapp%2Fconta');
  await expect(painel.heading('Sua conta')).toBeVisible();
  expect([...hosts].filter((host) => host.includes('example'))).toEqual([]);

  await page.getByRole('navigation').getByRole('button', { name: 'Sair' }).click();
  await expect(painel.heading('Entre para criar suas apresentações')).toBeVisible();
  await page.goto('/app/conta');
  await expect(page).toHaveURL(/\/entrar\?next=%2Fapp%2Fconta$/);

  expect(painel.errors).toEqual([]);
  await painel.close();
});

test('the editor refuses addresses that are not of the web', async ({ browser, request }) => {
  const owner = await newOwner(request);
  const deck = await prepareDeck(request, owner, { slideTitles: SLIDE_TITLES.slice(0, 3) });
  const painel = await Painel.open(browser);
  const { page } = painel;
  await painel.signIn(owner);
  await page.goto(`/app/d/${deck.id}`);
  await expect(page.getByText('3 de 3 links ligados')).toBeVisible();
  const calls = apiCalls(page);

  await painel.button('Adicionar link').click();
  const form = page.getByRole('dialog', { name: 'Novo link' });
  for (const address of [
    'javascript:alert(1)',
    'JavaScript:alert(document.cookie)',
    'data:text/html,<b>oi</b>',
    'file:///etc/hosts',
    'https://visitante:segredo@example.com/area',
    'uma palavra',
    '',
  ]) {
    await form.getByLabel('Endereço', { exact: true }).fill('example.org');
    await form.getByLabel('Endereço', { exact: true }).fill(address);
    await form.getByRole('button', { name: 'Guardar link' }).click();
    await expect(form.getByRole('alert'), address).toContainText('Este endereço não vale.');
    await expect(form, address).toBeVisible();
  }
  await form.getByRole('button', { name: 'Fechar' }).click();
  await expect(page.getByText('3 de 3 links ligados')).toBeVisible();
  await expect(page.getByText('Alterações não salvas')).toHaveCount(0);
  expect(calls).toEqual([]);

  // And the server does not take the word of the page.
  const bad = await api(request, owner, 'PATCH', `/api/decks/${deck.id}`, {
    data: {
      rev: 0,
      links: [{ id: 'mau', slide: 1, label: 'x', url: 'javascript:alert(1)', active: true }],
    },
  });
  expect(bad.status()).toBe(400);
  expect(painel.errors).toEqual([]);
  await painel.close();
});

test('the editor keeps what was typed on a conflict and warns before leaving unsaved', async ({
  browser,
  request,
}) => {
  const owner = await newOwner(request);
  const deck = await prepareDeck(request, owner, {
    slideTitles: SLIDE_TITLES.slice(0, 3),
    notes: {},
  });
  interface Detail {
    deck: { rev: number; title: string; plannedMinutes: number | null };
    links: { label: string }[];
    notes: Record<string, string>;
  }
  const read = () => apiJson<Detail>(request, owner, 'GET', `/api/decks/${deck.id}`);

  const painel = await Painel.open(browser);
  const { page } = painel;
  await painel.signIn(owner);
  await page.goto(`/app/d/${deck.id}`);
  await page.getByRole('tab', { name: 'Ajustes' }).click();
  await painel.field('Título').fill('Cidades que respiram, versão nova');
  await page.getByRole('tab', { name: 'Notas' }).click();
  await painel.field('Nota do slide 2').fill('Perguntar quem plantou uma árvore.');

  // Meanwhile, somewhere else.
  const before = await read();
  await apiJson(request, owner, 'PATCH', `/api/decks/${deck.id}`, {
    data: { rev: before.deck.rev, plannedMinutes: 45, notes: { '3': 'Nota de outro aparelho.' } },
  });

  await painel.button('Salvar').click();
  await expect(page.getByRole('alert')).toContainText('Esta apresentação mudou em outro lugar.');
  await expect(painel.field('Nota do slide 2')).toHaveValue('Perguntar quem plantou uma árvore.');
  await expect(page.getByText('Alterações não salvas')).toBeVisible();
  await painel.button('Carregar e manter o que digitei').click();
  await expect(
    page.getByText('Versão nova carregada com as suas mudanças por cima.'),
  ).toBeVisible();
  await expect(painel.field('Nota do slide 2')).toHaveValue('Perguntar quem plantou uma árvore.');
  await expect(painel.field('Nota do slide 3')).toHaveValue('Nota de outro aparelho.');
  await page.getByRole('tab', { name: 'Ajustes' }).click();
  await expect(painel.field('Título')).toHaveValue('Cidades que respiram, versão nova');
  await expect(painel.field('Duração prevista em minutos')).toHaveValue('45');
  await painel.button('Salvar').click();
  await expect(page.getByText('Alterações salvas.')).toBeVisible();
  const saved = await read();
  expect(saved.deck.title).toBe('Cidades que respiram, versão nova');
  expect(saved.deck.plannedMinutes).toBe(45);
  expect(saved.notes).toEqual({
    '2': 'Perguntar quem plantou uma árvore.',
    '3': 'Nota de outro aparelho.',
  });

  // Unsaved work: asked before leaving, and before closing the tab.
  await painel.field('Título').fill('Rascunho que não foi salvo');
  await expect(page.getByText('Alterações não salvas')).toBeVisible();
  const held = () =>
    page.evaluate(() => {
      const leaving = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(leaving);
      return leaving.defaultPrevented;
    });
  expect(await held(), 'closing the tab asks').toBe(true);
  const asked: string[] = [];
  page.once('dialog', (dialog) => {
    asked.push(dialog.message());
    void dialog.dismiss();
  });
  const home = page.getByRole('link', { name: 'Minhas apresentações' });
  await home.click();
  await expect.poll(() => asked).toEqual(['Há alterações não salvas. Sair mesmo assim?']);
  await expect(page).toHaveURL(new RegExp(`/app/d/${deck.id}$`));
  await expect(painel.field('Título')).toHaveValue('Rascunho que não foi salvo');
  page.once('dialog', (dialog) => void dialog.accept());
  await home.click();
  await expect(painel.heading('Minhas apresentações')).toBeVisible();
  expect((await read()).deck.title).toBe('Cidades que respiram, versão nova');

  expect(painel.errors).toEqual([]);
  await painel.close();
});

test('notes typed in the editor reach the remote and never the audience', async ({
  browser,
  request,
}) => {
  const owner = await newOwner(request);
  const titles = SLIDE_TITLES.slice(0, 4);
  const deck = await prepareDeck(request, owner, { slideTitles: titles, notes: {} });
  const detail = await apiJson<{ deck: { slides: { n: number; h1280: string; h1920: string }[] } }>(
    request,
    owner,
    'GET',
    `/api/decks/${deck.id}`,
  );
  const notes = [
    'Lembrar do bolo da Associação Fictícia.',
    'Segredo do segundo slide: falar devagar.',
    'Guardar esta para o fim.',
  ];

  const painel = await Painel.open(browser);
  const { page } = painel;
  const remoteAddresses = painel.remoteAddresses();
  await painel.signIn(owner);
  await page.goto(`/app/d/${deck.id}`);
  await page.getByRole('tab', { name: 'Notas' }).click();
  await page.getByText('Colar várias notas de uma vez').click();
  await painel.field('Texto com as notas').fill(notes.join('\n---\n'));
  await painel.button('Distribuir nas notas').click();
  await expect(painel.field('Nota do slide 2')).toHaveValue(notes[1] ?? '');
  await painel.button('Salvar e continuar').click();
  await expect(painel.heading('Sala pronta. Falta conectar o telão.')).toBeVisible();
  const room = await roomOnScreen(painel, remoteAddresses, deck, owner);

  const telao = await Telao.open(browser);
  const plateia = await Plateia.open(browser);
  const heard = { plateia: [] as string[], telao: [] as string[] };
  const listen = (screen: Telao | Plateia, into: string[]) => {
    screen.page.on('websocket', (socket) =>
      socket.on('framereceived', ({ payload }) => into.push(payload.toString())),
    );
    screen.page.on('response', (response) => {
      if (!response.url().includes('/api/j/')) return;
      void response.text().then((body) => into.push(body));
    });
  };
  listen(telao, heard.telao);
  listen(plateia, heard.plateia);
  await telao.pair(room);
  const remoto = await Remoto.open(browser);
  await remoto.scan(room);
  await plateia.enter(room);
  await expect(remoto.page.getByText(notes[0] ?? '')).toBeVisible();
  await remoto.next();
  await expect(remoto.page.getByText(notes[1] ?? '')).toBeVisible();
  await plateia.expectSlide(2, room);
  await telao.expectSlide(2, room);

  const fallback = await request.get(`/api/j/${room.code}/state?pid=${'a'.repeat(32)}`);
  expect(fallback.status()).toBe(200);
  heard.plateia.push(await fallback.text());

  const audience = heard.plateia.join('\n');
  expect(audience).toContain('"type":"snapshot"');
  expect(audience).toContain(detail.deck.slides[1]?.h1280);
  for (const note of notes) {
    expect(audience).not.toContain(note);
    expect(heard.telao.join('\n')).not.toContain(note);
    for (const screen of [plateia, telao]) await expect(screen.page.getByText(note)).toHaveCount(0);
  }
  expect(audience).not.toContain('"notes"');
  // Nor anything of the slides still to come.
  for (const slide of detail.deck.slides.filter(({ n }) => n > 2)) {
    expect(audience).not.toContain(slide.h1280);
    expect(audience).not.toContain(slide.h1920);
  }

  expect([painel, telao, remoto, plateia].flatMap((each) => each.errors)).toEqual([]);
  await Promise.all([painel, telao, remoto, plateia].map((each) => each.close()));
});

test('keyboard alone: sign in, add a link and open the room', async ({ browser, request }) => {
  const owner = await newOwner(request);
  const deck = await prepareDeck(request, owner, {
    slideTitles: SLIDE_TITLES.slice(0, 3),
    links: [],
  });
  const painel = await Painel.open(browser);
  const { page } = painel;
  const keyboard = page.keyboard;
  const reach = async (target: Locator) => {
    await tabTo(page, target);
    expect(await focusRing(page), `focus ring on ${target}`).toBe(true);
  };

  await page.goto('/entrar');
  await expect(painel.button('Entrar')).toBeVisible();
  await reach(painel.field('E-mail'));
  await keyboard.type(owner.email);
  await reach(painel.field('Senha'));
  await keyboard.type(owner.password);
  await keyboard.press('Enter');
  await expect(painel.heading('Minhas apresentações')).toBeVisible();

  await reach(painel.card(deck.title).getByRole('link', { name: 'Editar' }));
  await keyboard.press('Enter');
  await expect(painel.heading('Não achamos links no PDF')).toBeVisible();

  const add = painel.button('Adicionar link');
  await reach(add);
  await keyboard.press('Enter');
  const form = page.getByRole('dialog', { name: 'Novo link' });
  await reach(form.getByLabel('Endereço', { exact: true }));
  await keyboard.type('example.org/pelo-teclado');
  await reach(form.getByLabel('Rótulo', { exact: true }));
  await keyboard.type('Feito pelo teclado');
  await reach(form.getByLabel('Slide', { exact: true }));
  await keyboard.press('ArrowDown');
  await expect(form.getByLabel('Slide', { exact: true })).toHaveValue('2');
  await reach(form.getByRole('button', { name: 'Guardar link' }));
  await keyboard.press('Enter');
  await expect(form).toHaveCount(0);
  await expect(page.getByText('1 de 1 link ligado')).toBeVisible();
  await expect(add, 'the focus goes back to what opened the dialog').toBeFocused();

  const toggle = page.getByRole('switch', { name: 'Mostrar o link Feito pelo teclado' });
  await reach(toggle);
  await keyboard.press('Space');
  await expect(page.getByText('0 de 1 link ligado')).toBeVisible();
  await keyboard.press('Space');

  // The tabs move with the arrows.
  const links = page.getByRole('tab', { name: 'Links' });
  await links.focus();
  await keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Notas' })).toBeFocused();
  await keyboard.press('ArrowLeft');
  await expect(links).toBeFocused();

  await reach(painel.button('Salvar e continuar'));
  await keyboard.press('Enter');
  await expect(painel.heading('Sala pronta. Falta conectar o telão.')).toBeVisible();
  await reach(painel.button('Gerar outro PIN'));
  await reach(painel.button('Encerrar sala'));
  await keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Encerrar a sala?' });
  await reach(dialog.getByRole('button', { name: 'Encerrar agora' }));
  await keyboard.press('Enter');
  await expect(painel.heading('Nenhum celular entrou nesta sala')).toBeVisible();

  expect(painel.errors).toEqual([]);
  await painel.close();
});

test('a new PIN voids the old one, and disconnecting drops the screen and the phone', async ({
  browser,
  request,
}) => {
  const room = await openTestRoom(request, { slideTitles: SLIDE_TITLES.slice(0, 3) });
  const painel = await Painel.open(browser);
  const { page } = painel;
  const remoteAddresses = painel.remoteAddresses();
  await painel.signIn(room.owner);
  await page.goto(`/app/s/${room.id}`);
  await expect(painel.heading('Sala pronta. Falta conectar o telão.')).toBeVisible();
  const first = await painel.pin();
  await painel.button('Gerar outro PIN').click();
  await expect.poll(() => painel.pin()).not.toBe(first);
  const second = await painel.pin();

  const telao = await Telao.open(browser);
  await telao.page.goto('/screen');
  await telao.page.getByLabel('Código da sala').fill(room.code);
  const open = async (pin: string) => {
    await telao.page.getByLabel('PIN do telão').fill(pin);
    await telao.page.getByRole('button', { name: 'Abrir telão' }).click();
  };
  for (const old of new Set([room.screenPin, first])) {
    if (old === second) continue;
    await telao.page.goto(`/screen?c=${room.code}`);
    await open(old);
    await expect(telao.page.getByRole('alert'), old).toContainText('PIN incorreto');
  }
  await open(second);
  await telao.expectSlide(1, room);
  await expect(painel.region('Telão').getByText('O telão está conectado.')).toBeVisible();

  await expect.poll(() => remoteAddresses.length).toBeGreaterThan(0);
  const remoto = await Remoto.open(browser);
  await remoto.scan({ ...room, remoteUrl: remoteAddresses.at(-1) ?? '' });
  await expect(painel.heading('Tudo conectado.')).toBeVisible();

  await painel.button('Desconectar o telão').click();
  // The page leaves the talk at once and says why, both then and when it is opened again.
  for (const again of [false, true]) {
    if (again) await telao.page.goto(`/screen/${room.code}`);
    await expect(telao.page).toHaveURL(new RegExp(`/screen\\?c=${room.code}$`));
    await expect(telao.page.getByRole('alert')).toContainText(
      'Este navegador não tem acesso à sala.',
    );
    await expect(telao.page.getByRole('img', { name: /^Slide \d/ })).toHaveCount(0);
  }
  await expect(painel.heading('Sala pronta. Falta conectar o telão.')).toBeVisible();

  await painel.button('Desconectar o celular').click();
  await expect(remoto.forward).toHaveCount(0);
  await expect(remoto.page.getByRole('heading', { name: 'Celular não pareado' })).toBeVisible();
  await remoto.page.reload();
  await expect(remoto.page.getByRole('heading', { name: 'Celular não pareado' })).toBeVisible();

  expect([painel, telao, remoto].flatMap((each) => each.errors)).toEqual([]);
  await Promise.all([painel, telao, remoto].map((each) => each.close()));
});

// -------------------------------------------------------------------- every screen of the panel

/** 120 characters, the longest title the panel accepts. */
const LONG_TITLE =
  'Arborização, calçadas e água da chuva: o que três anos de oficinas em bairros fictícios ensinaram sobre ruas frescas';
const UNBROKEN_TITLE = `Planejamentoparticipativodearborizaçãourbana${'interdisciplinar'.repeat(5)}`;
const LONG_LINKS = [
  {
    id: 'longo',
    slide: 1,
    label: `Relatoriocompletodasoficinasdearborizacao${'dobairro'.repeat(9)}`,
    url: `https://example.org/${'uma-pasta-com-nome-comprido/'.repeat(8)}arquivo.pdf`,
  },
  ...LINKS,
];
const LONG_NAME = 'Mariana Aparecida dos Exemplos de Albuquerque e Vasconcelos';

interface Visit {
  name: string;
  painel: Painel;
}

/**
 * Brings the panel to each of its screens, with the longest words it accepts, and calls `look`
 * on every one.
 */
async function eachPanelScreen(
  browser: Browser,
  look: (visit: Visit) => Promise<void>,
  request: Parameters<typeof newOwner>[0],
): Promise<void> {
  const owner = await newOwner(request, { name: LONG_NAME });
  const slideTitles = SLIDE_TITLES.slice(0, 3);
  const deck = await prepareDeck(request, owner, {
    title: LONG_TITLE,
    slideTitles,
    links: LONG_LINKS,
    notes: { '1': 'Umanotasemespaço'.repeat(20) },
  });
  await prepareDeck(request, owner, {
    title: UNBROKEN_TITLE.slice(0, 120),
    slideTitles,
    links: [],
  });
  await prepareDeck(request, owner, { title: 'Curta', slideTitles, links: [] });
  // Up to the limit, which is when the panel offers to delete each one.
  for (let i = 4; i <= 10; i += 1) {
    await prepareDeck(request, owner, { title: `Aula ${i}`, slideTitles: ['Aula'], links: [] });
  }

  // A talk with numbers in it, then a room that is still on.
  const openRoom = () =>
    apiJson<{ id: string; code: string }>(request, owner, 'POST', '/api/rooms', {
      data: { deckId: deck.id },
    });
  // One nobody came to, for the summary with nothing in it.
  const silent = await openRoom();
  await apiJson(request, owner, 'POST', `/api/rooms/${silent.id}/end`);
  const talk = await openRoom();
  const pid = 'b'.repeat(32);
  for (const [path, data] of [
    ['react', { pid, kind: 'clap', count: 3 }],
    ['click', { pid, linkId: 'longo' }],
  ] as const) {
    expect((await request.post(`/api/j/${talk.code}/${path}`, { data })).status()).toBe(204);
  }
  await apiJson(request, owner, 'POST', `/api/rooms/${talk.id}/end`);

  const anonymous = await Painel.open(browser);
  for (const [name, path, title] of [
    ['entrar', '/entrar', 'Entre para criar suas apresentações'],
    ['criar-conta', '/entrar?modo=criar', 'Crie sua conta'],
    ['recuperar', '/entrar?modo=recuperar', 'Recupere sua senha'],
  ] as const) {
    await anonymous.page.goto(path);
    await expect(anonymous.heading(title)).toBeVisible();
    await look({ name, painel: anonymous });
  }
  await anonymous.close();

  const painel = await Painel.open(browser);
  const { page } = painel;
  await painel.signIn(owner);
  await expect(painel.card(LONG_TITLE)).toBeVisible();
  await expect(page.getByText(/^Última palestra/)).toBeVisible();
  await look({ name: 'painel-cheio', painel });

  await page.goto(`/app/r/${talk.id}`);
  await expect(painel.heading('1 celular acompanhou sua palestra')).toBeVisible();
  await look({ name: 'resumo', painel });
  await page.goto(`/app/r/${silent.id}`);
  await expect(painel.heading('Nenhum celular entrou nesta sala')).toBeVisible();
  await look({ name: 'resumo-vazio', painel });

  const live = await openRoom();
  await page.goto('/app');
  await expect(painel.button('Apagar').first()).toBeVisible();
  await expect(page.getByText(`Você tem uma sala no ar, com o código ${live.code}.`)).toBeVisible();
  await look({ name: 'painel-no-ar', painel });
  await page.goto(`/app/s/${live.id}`);
  await expect(page.getByRole('img', { name: QR_LABEL })).toBeVisible();
  await painel.pin();
  await look({ name: 'sala-pronta', painel });
  await painel.button('Encerrar sala').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await look({ name: 'sala-encerrar', painel });

  await page.goto(`/app/d/${deck.id}`);
  await expect(page.getByText(/links ligados/)).toBeVisible();
  await look({ name: 'editor-links', painel });
  await painel.button('Adicionar link').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Guardar link' }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible();
  await look({ name: 'editor-novo-link', painel });
  await page.getByRole('dialog').getByRole('button', { name: 'Fechar' }).click();
  await page.getByRole('tab', { name: 'Notas' }).click();
  await expect(painel.field('Nota do slide 1')).toBeVisible();
  await look({ name: 'editor-notas', painel });
  await page.getByRole('tab', { name: 'Ajustes' }).click();
  await expect(painel.field('Título')).toBeVisible();
  await look({ name: 'editor-ajustes', painel });

  await page.goto('/app/conta');
  await expect(painel.heading('Sua conta')).toBeVisible();
  await expect(page.getByText('de 10 apresentações salvas')).toBeVisible();
  await look({ name: 'conta', painel });
  await painel.close();

  const empty = await newOwner(request, { verified: false, name: LONG_NAME });
  const fresh = await Painel.open(browser);
  await fresh.signIn(empty);
  await expect(fresh.page.getByText('Falta confirmar o e-mail.')).toBeVisible();
  await look({ name: 'painel-vazio-sem-confirmar', painel: fresh });
  await fresh.page.goto('/entrar?modo=confirmar');
  await expect(fresh.heading('Confirme seu e-mail')).toBeVisible();
  await look({ name: 'confirmar-email', painel: fresh });
  // Confirmed, and with a file that is refused before anything is sent.
  await fresh.button('Reenviar e-mail').click();
  await confirmEmail(request, empty.email);
  await fresh.button('Já confirmei').click();
  await fresh.choose(fresh.button('Escolher arquivo'), pdfFile('trancado.pdf', makeLockedPdf()));
  await expect(
    fresh.page.getByRole('heading', { name: 'Não dá para usar este arquivo' }),
  ).toBeVisible();
  await look({ name: 'envio-recusado', painel: fresh });
  await fresh.close();

  const outsider = await newOwner(request, { invited: false, name: LONG_NAME });
  const waiting = await Painel.open(browser);
  await waiting.page.goto('/entrar');
  await waiting.fillCredentials(outsider.email, outsider.password);
  await waiting.button('Entrar').click();
  await expect(waiting.heading('Você está na lista de espera')).toBeVisible();
  await look({ name: 'lista-de-espera', painel: waiting });
  await waiting.close();
}

test('[S4] no panel screen scrolls sideways or cuts words from 360 to 1280', async ({
  browser,
  request,
}) => {
  test.setTimeout(150_000);
  const problems: string[] = [];
  await eachPanelScreen(
    browser,
    async ({ name, painel }) => {
      const { page } = painel;
      for (const width of [360, 390, 768, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        for (const problem of await layoutProblems(page)) {
          problems.push(`${name} at ${width}: ${problem}`);
        }
        // Kept with the results, to compare by eye.
        if (width !== 360) {
          await page.screenshot({
            path: test.info().outputPath(`${name}-${width}.png`),
            fullPage: true,
          });
        }
      }
      await page.setViewportSize({ width: 1280, height: 800 });
    },
    request,
  );
  expect(problems).toEqual([]);
});

test('[S6] axe finds nothing serious on the panel screens, wide and narrow', async ({
  browser,
  request,
}) => {
  test.setTimeout(150_000);
  const problems: string[] = [];
  await eachPanelScreen(
    browser,
    async ({ name, painel }) => {
      const { page } = painel;
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 800 });
        const { violations } = await new AxeBuilder({ page }).analyze();
        for (const violation of violations) {
          if (violation.impact !== 'serious' && violation.impact !== 'critical') continue;
          const where = violation.nodes.map((node) => node.target.join(' ')).slice(0, 3);
          problems.push(`${name} at ${width}: ${violation.id} on ${where.join(', ')}`);
        }
      }
      await page.setViewportSize({ width: 1280, height: 800 });
    },
    request,
  );
  expect(problems).toEqual([]);
});

test('sign-in, the panel and a room on the engine of the iPhone @webkit', async ({
  browser,
  browserName,
  request,
}) => {
  const owner = await newOwner(request);
  const deck = await prepareDeck(request, owner, { slideTitles: SLIDE_TITLES.slice(0, 3) });
  const painel = await Painel.open(browser);
  const { page } = painel;
  await painel.signIn(owner);
  await expect(painel.card(deck.title)).toContainText('3 slides, 3 links');

  await painel.choose(
    painel.button('Escolher arquivo'),
    pdfFile('Feito no WebKit.pdf', await makeTestPdf({ pages: 3 })),
  );
  const choice = painel.heading('Como a plateia vai ver no celular?');
  const refused = page.getByRole('heading', { name: 'Não dá para usar este arquivo' });
  await expect(choice.or(refused)).toBeVisible({ timeout: 45_000 });
  if (await refused.isVisible()) {
    // Without a WebP encoder the page must say so, and what to do.
    await expect(page.getByRole('alert')).toContainText(
      'Este navegador não consegue preparar as imagens. Use o Chrome, o Edge ou o Firefox.',
    );
    const description = `${browserName} could not encode WebP: upload refused with the message`;
    test.info().annotations.push({ type: 'webkit', description });
    console.log(description);
    await painel.button('Fechar').click();
  } else {
    await painel.decidePhoneLater();
    await expect(page.getByText('3 slides prontos')).toBeVisible();
    console.log(`${browserName}: the PDF was read and sent`);
    await page.getByRole('link', { name: 'Minhas apresentações' }).click();
  }

  await painel.card(deck.title).getByRole('button', { name: 'Abrir sala' }).click();
  await expect(painel.heading('Sala pronta. Falta conectar o telão.')).toBeVisible();
  await painel.pin();
  await expect(page.getByRole('img', { name: QR_LABEL })).toBeVisible();

  expect(painel.errors).toEqual([]);
  await painel.close();
});
