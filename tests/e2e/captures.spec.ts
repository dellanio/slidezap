/*
 * A picture of every screen that has an approved reference (01 to 12), with fictitious data close
 * to what the references show, kept in `test-results/captures/` to be compared by eye. Nothing is
 * compared pixel by pixel: the test only makes sure that what was photographed had loaded.
 */
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { expect, test, type Locator, type Page } from '@playwright/test';
import WebSocket from 'ws';
import { apiJson, newOwner } from './support/account.ts';
import { closeImageBrowser } from './support/images.ts';
import { Plateia, Remoto, Telao } from './support/pages.ts';
import { Painel } from './support/panel.ts';
import { prepareDeck, type TestLink, type TestRoom } from './support/room.ts';

const FOLDER = fileURLToPath(new URL('../../test-results/captures/', import.meta.url));
const DECK = 'Cidades que esfriam';
const NOTE =
  'Contar o caso da Rua das Flores. Perguntar quem já trocou de calçada por causa do sol.';
const TITLES = [
  DECK,
  'O calor não é igual',
  'Onde o calor fica',
  'O que a árvore faz',
  'Três ruas medidas',
  'Quem anda a pé',
  'Sombra é infraestrutura',
  'Onde plantar primeiro',
  'Escolha das espécies',
  'O solo por baixo',
  'Água de chuva',
  'Quanto custa por rua',
  'Quem cuida depois',
  'O primeiro verão',
  'Calçadas e raízes',
  'Fiação e poda',
  'Escolas primeiro',
  'Praças de bolso',
  'O que medir',
  'Um ano depois',
  'O que deu errado',
  'Como participar',
  'Próximos passos',
  'Fale com a autora',
];
const link = (id: string, slide: number, label: string, path: string): TestLink => ({
  id,
  slide,
  label,
  url: `https://exemplo.org.br/${path}`,
});
const DECK_LINKS = [
  link('mapa', 3, 'Mapa de calor da cidade', 'mapa'),
  link('manual', 7, 'Manual de arborização urbana', 'manual'),
  link('especies', 7, 'Lista de espécies nativas', 'especies'),
  link('custos', 12, 'Planilha de custos por rua', 'custos'),
  link('contato', 24, 'Fale com a autora', 'contato'),
];
const OTHER_TITLES = [
  'Contrato sem susto',
  ...Array.from({ length: 17 }, (_, i) => `Cláusula ${i + 1}`),
];

test.afterAll(closeImageBrowser);

/** Audience sockets opened from the test itself: a room full of phones without a browser each. */
class Crowd {
  readonly #phones: WebSocket[] = [];

  constructor(
    private readonly origin: string,
    private readonly code: string,
  ) {}

  async join(count: number): Promise<WebSocket[]> {
    const url = `${this.origin.replace(/^http/, 'ws')}/ws/${this.code}/audience`;
    const joined = await Promise.all(
      Array.from(
        { length: count },
        () =>
          new Promise<WebSocket>((resolve, reject) => {
            const socket = new WebSocket(url, { origin: this.origin });
            socket.once('error', reject);
            socket.once('open', () => {
              const participantId = randomBytes(16).toString('hex');
              socket.send(JSON.stringify({ type: 'hello', participantId }));
              resolve(socket);
            });
          }),
      ),
    );
    this.#phones.push(...joined);
    return joined;
  }

  say(which: readonly WebSocket[], message: object): void {
    for (const socket of which) socket.send(JSON.stringify(message));
  }

  close(): void {
    for (const socket of this.#phones) socket.close();
  }
}

/** The words are in their own fonts and every picture on the page has arrived. */
async function loaded(page: Page, pictures: number): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(async () => {
        await document.fonts.ready;
        const faces = [...document.fonts].filter((face) => face.status === 'loaded');
        return [...new Set(faces.map((face) => face.family.replaceAll('"', '')))].sort();
      }),
    )
    .toEqual(['Sofia Sans', 'Sofia Sans Extra Condensed']);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const shown = [...document.images].filter((image) => image.checkVisibility());
        return shown.every((image) => image.complete && image.naturalWidth > 0) ? shown.length : -1;
      }),
    )
    .toBeGreaterThanOrEqual(pictures);
}

interface Shot {
  ready: Locator;
  pictures?: number;
  sizes: readonly (readonly [width: number, height: number])[];
  /** Panel and site pages are longer than the window; the live screens never are. */
  fullPage?: boolean;
}

const DESKTOP = [1280, 800] as const;
const PHONE = [390, 844] as const;
const WALL = [1280, 720] as const;

async function capture(page: Page, name: string, shot: Shot): Promise<void> {
  const before = page.viewportSize();
  for (const [width, height] of shot.sizes) {
    await page.setViewportSize({ width, height });
    await expect(shot.ready).toBeVisible();
    await loaded(page, shot.pictures ?? 0);
    const suffix = height === WALL[1] ? `${width}x${height}` : `${width}`;
    await page.screenshot({ path: `${FOLDER}${name}-${suffix}.png`, fullPage: shot.fullPage });
  }
  if (before) await page.setViewportSize(before);
}

test('[S8] a capture of every screen that has a reference', async ({
  browser,
  request,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const origin = baseURL ?? '';
  const title = (name: string | RegExp, page: Page) =>
    page.getByRole('heading', { level: 1, name });

  const visitor = await Painel.open(browser);
  await visitor.page.goto('/');
  await capture(visitor.page, '01-home', {
    ready: title(/Sua apresentação ao vivo/, visitor.page),
    sizes: [DESKTOP, PHONE],
    fullPage: true,
  });
  await visitor.page.goto('/entrar');
  await capture(visitor.page, '02-sign-in', {
    ready: title('Entre para criar suas apresentações', visitor.page),
    sizes: [DESKTOP, PHONE],
    fullPage: true,
  });
  await visitor.close();

  const owner = await newOwner(request, { name: 'Marina Couto' });
  const open = async (deckId: string) =>
    apiJson<{ id: string; code: string }>(request, owner, 'POST', '/api/rooms', {
      data: { deckId },
    });

  // A talk already given, which the dashboard remembers.
  const used = await prepareDeck(request, owner, {
    title: 'Contrato sem susto',
    slideTitles: OTHER_TITLES,
    links: DECK_LINKS.slice(0, 3),
  });
  const past = await open(used.id);
  const pastCrowd = new Crowd(origin, past.code);
  await pastCrowd.join(64);
  await apiJson(request, owner, 'POST', `/api/rooms/${past.id}/end`);
  pastCrowd.close();
  await expect
    .poll(async () => {
      const report = await apiJson<{ summary: { uniqueDevices: number } | null }>(
        request,
        owner,
        'GET',
        `/api/rooms/${past.id}/report`,
      );
      return report.summary?.uniqueDevices;
    })
    .toBe(64);

  const deck = await prepareDeck(request, owner, {
    title: DECK,
    slideTitles: TITLES,
    links: DECK_LINKS,
    notes: { '7': NOTE },
    plannedMinutes: 40,
  });
  // The last link is switched off, as on the reference of the review.
  const detail = await apiJson<{ deck: { rev: number } }>(
    request,
    owner,
    'GET',
    `/api/decks/${deck.id}`,
  );
  await apiJson(request, owner, 'PATCH', `/api/decks/${deck.id}`, {
    data: {
      rev: detail.deck.rev,
      links: DECK_LINKS.map((each) => ({ ...each, active: each.id !== 'contato' })),
    },
  });

  const painel = await Painel.open(browser);
  const { page } = painel;
  const remoteAddresses = painel.remoteAddresses();
  await painel.signIn(owner);
  await expect(page.getByText(/^Última palestra/)).toBeVisible();
  await capture(page, '03-dashboard', {
    ready: painel.card(DECK),
    sizes: [DESKTOP, PHONE],
    fullPage: true,
  });
  await page.goto(`/app/d/${deck.id}`);
  await expect(page.getByText('4 de 5 links ligados')).toBeVisible();
  await capture(page, '04-links', {
    ready: painel.heading('Confira os links que achamos no PDF'),
    pictures: 5,
    sizes: [DESKTOP, PHONE],
    fullPage: true,
  });

  await page.getByRole('link', { name: 'Minhas apresentações' }).click();
  await painel.card(DECK).getByRole('button', { name: 'Abrir sala' }).click();
  await expect(page).toHaveURL(/\/app\/s\/[^/]+$/);
  const roomId = page.url().split('/').at(-1) ?? '';
  const code = (await painel.audiencePath()).split('/').at(-1) ?? '';
  const pin = await painel.pin();
  await expect.poll(() => remoteAddresses.length).toBeGreaterThan(0);
  const room: TestRoom = {
    id: roomId,
    owner,
    code,
    audienceUrl: `/j/${code}`,
    screenPin: pin,
    remoteUrl: remoteAddresses.at(-1) ?? '',
    title: DECK,
    total: deck.total,
    links: deck.links,
    titleOf: deck.titleOf,
  };

  // A real phone holds its screen awake; this browser cannot, and would add a warning.
  const remoto = await Remoto.open(browser);
  await remoto.context.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'wakeLock', {
      configurable: true,
      value: {
        request: () =>
          Promise.resolve({ released: false, release: () => {}, addEventListener: () => {} }),
      },
    });
  });
  await remoto.scan(room);
  await expect(
    painel.region('Seu celular - Controlar Apresentação').getByText('conectado', { exact: true }),
  ).toBeVisible();
  await capture(page, '05-room-ready', {
    ready: painel.heading('Sala pronta. Falta conectar o telão.'),
    sizes: [DESKTOP, PHONE],
    fullPage: true,
  });

  const telao = await Telao.open(browser, { viewport: { width: 1280, height: 720 } });
  await telao.pair(room);
  // The notice of the slides being stored comes and goes: the picture is taken after it.
  const stored = telao.page.getByText('Pronto para ficar sem internet');
  await expect(stored).toBeVisible({ timeout: 30_000 });
  await expect(stored).toHaveCount(0, { timeout: 15_000 });
  await capture(telao.page, '06-screen-opening', {
    ready: telao.page.getByText('Aponte a câmera e acompanhe no seu celular'),
    pictures: 1,
    sizes: [WALL, DESKTOP],
  });

  const plateia = await Plateia.open(browser);
  // The phones of the references have a share menu.
  await plateia.context.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'share', {
      configurable: true,
      value: () => Promise.resolve(),
    });
  });
  await plateia.enter(room);
  const crowd = new Crowd(origin, code);
  const first = await crowd.join(130);
  await expect(remoto.page.getByText('131 na sala')).toBeVisible();
  for (let n = 2; n <= 7; n += 1) {
    await remoto.next();
    await plateia.expectSlide(n, room);
  }
  await telao.expectSlide(7, room);
  await plateia.expectSlideImage(7, room.titleOf(7));
  await capture(plateia.page, '09-audience-live', {
    ready: plateia.heading(7, room),
    pictures: 1,
    sizes: [PHONE, DESKTOP],
  });

  await remoto.tap(remoto.poll);
  await plateia.option('Concordo').click();
  crowd.say(first.slice(0, 85), { type: 'vote', choice: 'up' });
  crowd.say(first.slice(85, 116), { type: 'vote', choice: 'down' });
  await plateia.expectScore(86, 31);
  await telao.expectScore(86, 31);
  await capture(plateia.page, '10-audience-vote', {
    ready: plateia.page.getByText('Seu voto foi enviado.', { exact: false }),
    pictures: 1,
    sizes: [PHONE, DESKTOP],
  });

  crowd.say(first.slice(0, 23), { type: 'react', kind: 'clap', count: 1 });
  await expect(remoto.page.getByText('23 reações nos últimos 10 s')).toBeVisible();
  await capture(remoto.page, '08-remote', {
    ready: remoto.page.getByText(NOTE),
    pictures: 2,
    sizes: [PHONE],
  });

  await telao.expectScore(86, 31);
  await loaded(telao.page, 1);
  // The claps sent for the remote leave the wall first, so that the picture shows a mix.
  await expect(telao.page.locator('.reacao')).toHaveCount(0);
  for (const [index, kind] of (['clap', 'heart', 'idea'] as const).entries()) {
    crowd.say(first.slice(30 + index * 2, 32 + index * 2), { type: 'react', kind, count: 1 });
  }
  // Each one starts at its own moment and fades in: the picture waits for several to be seen.
  await expect
    .poll(() =>
      telao.page
        .locator('.reacao')
        .evaluateAll(
          (nodes) => nodes.filter((node) => Number(getComputedStyle(node).opacity) > 0.9).length,
        ),
    )
    .toBeGreaterThanOrEqual(4);
  await telao.page.screenshot({ path: `${FOLDER}07-screen-vote-1280x720.png` });
  // The bar follows the votes.
  const [agree, disagree] = await Promise.all(
    (['Concordo', 'Discordo'] as const).map((side) => telao.score(side).boundingBox()),
  );
  const share = (agree?.width ?? 0) / ((agree?.width ?? 0) + (disagree?.width ?? 1));
  expect(share).toBeCloseTo(86 / 117, 1);

  // What the summary will count: eleven leave, eleven others arrive, links are opened.
  crowd.say(first.slice(0, 130), { type: 'react', kind: 'clap', count: 4 });
  for (const socket of first.slice(119)) socket.close();
  await expect(remoto.page.getByText('120 na sala')).toBeVisible();
  const later = await crowd.join(11);
  await expect(remoto.page.getByText('131 na sala')).toBeVisible();
  await remoto.tap(remoto.poll);
  for (let n = 8; n <= 12; n += 1) {
    await remoto.next();
    await plateia.expectSlide(n, room);
  }
  const phones = [...first.slice(0, 56), ...later];
  crowd.say(phones.slice(0, 58), { type: 'clickLink', linkId: 'manual' });
  crowd.say(phones.slice(0, 41), { type: 'clickLink', linkId: 'especies' });
  crowd.say(phones.slice(34, 67), { type: 'clickLink', linkId: 'mapa' });
  crowd.say(phones.slice(48, 67), { type: 'clickLink', linkId: 'custos' });
  // A change of slide after the clicks: they were all read by the room before it.
  await remoto.previous();
  await plateia.expectSlide(11, room);

  await remoto.end();
  await expect(plateia.linksTitle).toBeVisible();
  await capture(plateia.page, '11-audience-links', {
    ready: plateia.page.getByRole('link', { name: /Planilha de custos por rua/ }),
    pictures: 1,
    sizes: [PHONE, DESKTOP],
    // The ways of taking the links are below the fold on a phone.
    fullPage: true,
  });

  await page.goto(`/app/r/${roomId}`);
  await capture(page, '12-summary', {
    ready: painel.heading('142 celulares acompanharam sua palestra'),
    sizes: [DESKTOP, PHONE],
    fullPage: true,
  });

  crowd.close();
  expect([painel, telao, remoto, plateia].flatMap((each) => each.errors)).toEqual([]);
  await Promise.all([painel, telao, remoto, plateia].map((each) => each.close()));
});
