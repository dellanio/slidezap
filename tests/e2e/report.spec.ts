/*
 * The full report of a talk: a rehearsal that is wiped, a short talk with known events, the same
 * numbers on screen and in the exported file, who may read it, and the screen in every state.
 */
import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { api, newOwner } from './support/account.ts';
import { closeImageBrowser } from './support/images.ts';
import { Plateia, Remoto, Telao } from './support/pages.ts';
import { layoutProblems, Painel } from './support/panel.ts';
import { openTestRoom } from './support/room.ts';

const WIDTHS = [360, 390, 768, 1280, 1920];

test.afterAll(closeImageBrowser);

async function seriousViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
}

/** A picture of the whole page, kept with the results of the run. */
async function picture(page: Page, name: string): Promise<void> {
  await page.screenshot({ path: test.info().outputPath(`relatorio-${name}.png`), fullPage: true });
}

/** `[S4]` at every width and `[S6]` at a phone and a computer, with the tables open. */
async function expectSound(page: Page, state: string): Promise<void> {
  const name = state.replace(/\W+/g, '-');
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await picture(page, `${name}-${width}`);
  }
  // Each click takes one out of the locator, so the first is always the next to open.
  const closed = page.locator('details:not([open]) > summary');
  while ((await closed.count()) > 0) await closed.first().click();
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    expect(await layoutProblems(page), `[S4] ${state} ${width}`).toEqual([]);
    if (width === 390 || width === 1280) {
      expect(await seriousViolations(page), `[S6] ${state} ${width}`).toEqual([]);
    }
  }
  await page.setViewportSize({ width: 1280, height: 800 });
}

/** The rows of the table that a summary opens, cell by cell. */
async function tableRows(page: Page, summary: string): Promise<string[][]> {
  const details = page.locator('details').filter({ hasText: summary });
  if (!(await details.getAttribute('open').then((open) => open !== null))) {
    await details.locator('summary').click();
  }
  await expect(details.locator('tbody tr').first()).toBeVisible();
  return details
    .locator('tbody tr')
    .evaluateAll((rows) =>
      rows.map((row) => [...row.children].map((cell) => (cell.textContent ?? '').trim())),
    );
}

interface Exported {
  format: string;
  version: number;
  talk: { title: string };
  summary: {
    uniqueDevices: number;
    peak: number;
    reactionsTotal: number;
    reactionsByKind: Record<string, number>;
    polls: unknown[];
  };
  slides: { slide: number; seconds: number; reactions: number; clicks: number }[];
  links: { slide: number; label: string; clicks: number }[];
  timeline: { points: { t: number; reactions: number; connected: number }[] };
}

/** A phone sends at most one reaction message a second: taps in between leave a second later. */
const landed = (page: Page) => page.waitForTimeout(1500);
const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

test('a rehearsal is wiped, and the talk reads the same on screen and in the file', async ({
  browser,
  request,
}) => {
  test.setTimeout(150_000);
  const room = await openTestRoom(request, {
    title: 'Ação climática: parte 1',
    slideTitles: ['Abertura', 'Sombra', 'Encerramento'],
  });
  const telao = await Telao.open(browser);
  await telao.pair(room);
  const remoto = await Remoto.open(browser);
  await remoto.scan(room);
  const first = await Plateia.open(browser);
  const second = await Plateia.open(browser);
  for (const phone of [first, second]) {
    await phone.context.route(/example\.(com|net|org)/, (route) => route.fulfill({ body: 'ok' }));
  }
  await first.enter(room);
  await second.enter(room);

  const react = (phone: Plateia, name: string) =>
    phone.page.getByRole('button', { name, exact: true }).click();
  const openLink = async (phone: Plateia) => {
    const popup = phone.page.waitForEvent('popup');
    await phone.page
      .getByRole('link', { name: /Guia de arborização/ })
      .first()
      .click();
    await (await popup).close();
  };
  const vote = async (up: number, down: number) => {
    await remoto.tap(remoto.poll);
    await first.option('Concordo').click();
    await second.option(down ? 'Discordo' : 'Concordo').click();
    await first.expectScore(up, down);
  };

  // The rehearsal.
  await remoto.next();
  await second.expectSlide(2, room);
  await react(first, 'Palmas');
  await react(second, 'Palmas');
  await openLink(second);
  await vote(2, 0);
  await remoto.previous();
  // With the poll open the phone shows the question under the slide, not the slide's title.
  await first.expectSlideImage(1, 'Abertura');
  await landed(first.page);

  const painel = await Painel.open(browser, { acceptDownloads: true });
  const { page } = painel;
  await painel.signIn(room.owner);
  await page.goto(`/app/s/${room.id}`);
  await painel.button('Zerar métricas').click();
  const dialog = page.getByRole('dialog', { name: 'Zerar as métricas?' });
  await expect(dialog).toContainText('Use depois do ensaio.');
  expect(await seriousViolations(page)).toEqual([]);
  expect(await layoutProblems(page)).toEqual([]);
  await picture(page, 'zerar');
  await dialog.getByRole('button', { name: 'Zerar agora' }).click();
  await expect(page.getByText('Métricas zeradas.')).toBeVisible();
  await expect(dialog).toBeHidden();
  // The room goes on: same slide, the poll of the rehearsal gone, its links still there.
  await first.expectSlide(1, room);
  await expect(first.option('Concordo')).toHaveCount(0);
  await expect(first.page.getByRole('link', { name: /Guia de arborização/ })).toBeVisible();

  // The talk: claps on 1; a heart, a click and a poll on 2; two ideas on 3.
  await react(first, 'Palmas');
  await react(second, 'Palmas');
  await landed(first.page);
  await remoto.next();
  await first.expectSlide(2, room);
  await react(first, 'Amei');
  await openLink(first);
  await vote(1, 1);
  await page.waitForTimeout(1600);
  // With the poll closed the phones have their reactions back.
  await remoto.tap(remoto.poll);
  await expect(second.option('Concordo')).toHaveCount(0);
  await remoto.next();
  await second.expectSlide(3, room);
  await react(second, 'Boa ideia');
  await react(second, 'Boa ideia');
  await landed(second.page);
  await remoto.end();

  await page.goto(`/app/r/${room.id}`);
  await expect(painel.heading('2 celulares acompanharam sua palestra')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Relatório completo' })).toBeVisible();

  const slides = await tableRows(page, 'Ver os slides em tabela');
  const timeline = await tableRows(page, 'Ver a linha do tempo em tabela');

  const downloading = page.waitForEvent('download');
  await painel.button('Exportar JSON').click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(
    /^slidezap-acao-climatica-parte-1-\d{4}-\d{2}-\d{2}\.json$/,
  );
  const text = await readFile(await download.path(), 'utf8');
  const file = JSON.parse(text) as Exported;

  expect(file).toMatchObject({
    format: 'slidezap.report',
    version: 1,
    talk: { title: 'Ação climática: parte 1' },
    summary: {
      uniqueDevices: 2,
      peak: 2,
      reactionsTotal: 5,
      reactionsByKind: { clap: 2, heart: 1, idea: 2 },
      polls: [{ slide: 2, up: 1, down: 1 }],
    },
  });
  expect(file.slides.map(({ slide, reactions, clicks }) => [slide, reactions, clicks])).toEqual([
    [1, 2, 0],
    [2, 1, 1],
    [3, 2, 0],
  ]);
  expect(file.slides[1]?.seconds).toBeGreaterThanOrEqual(1);
  expect(file.links.map((link) => link.clicks)).toEqual([1, 0, 0]);
  expect(file.timeline.points.reduce((sum, point) => sum + point.reactions, 0)).toBe(5);
  expect(Math.max(...file.timeline.points.map((point) => point.connected))).toBe(2);
  for (const hidden of [room.id, room.owner.uid, room.owner.email, '"pid"', '"uid"']) {
    expect(text).not.toContain(hidden);
  }

  // The screen says what the file says.
  expect(slides).toEqual(
    file.slides.map((slide) => [
      String(slide.slide),
      `${slide.seconds}\u00a0s`,
      String(slide.reactions),
      String(slide.clicks),
    ]),
  );
  expect(timeline).toEqual(
    file.timeline.points.map((point) => [
      clock(point.t),
      String(point.connected),
      String(point.reactions),
    ]),
  );
  const polls = page.getByRole('region', { name: 'Votações' });
  await expect(polls.getByRole('row', { name: '1ª, no slide 2 1 1' })).toBeVisible();
  const kinds = page.getByRole('region', { name: 'Reações por tipo' }).getByRole('listitem');
  await expect(kinds).toHaveText([/Palmas\s*2/, /Boa ideia\s*2/, /Amei\s*1/]);
  const links = page.getByRole('region', { name: 'Cliques por link' }).getByRole('listitem');
  await expect(links.first()).toHaveText(/Slide 2: Guia de arborização\s*1/);
  await expect(links).toHaveCount(3);

  await expectSound(page, 'short talk');
  expect(painel.errors).toEqual([]);

  // Another account finds no such room.
  const intruder = await newOwner(request);
  const refused = await api(request, intruder, 'GET', `/api/rooms/${room.id}/report`);
  expect(refused.status()).toBe(404);
  const other = await Painel.open(browser);
  await other.signIn(intruder);
  await other.page.goto(`/app/r/${room.id}`);
  await expect(other.heading('Sala apagada')).toBeVisible();
  await expect(other.page.getByRole('heading', { name: 'Relatório completo' })).toHaveCount(0);
  await expect(other.button('Exportar JSON')).toHaveCount(0);
  await expect(other.page.getByText('Ação climática')).toHaveCount(0);

  await other.close();
  await painel.close();
  for (const screen of [telao, remoto, first, second]) await screen.close();
});

/** A report made up for the screen alone, answered in place of the server's. */
function answer({ slides = 1, points = 1, reactions = 0, full = true, summary = true } = {}) {
  const startedAt = Date.UTC(2026, 11, 21, 15);
  const numbers = {
    uniqueDevices: reactions ? 300 : 0,
    peak: reactions ? 300 : 0,
    openedLinkPct: reactions ? 100 : 0,
    reactionsTotal: reactions * points,
    reactionsByKind: reactions ? { clap: reactions * points } : {},
    polls: reactions
      ? Array.from({ length: 12 }, (_, i) => ({ slide: i + 1, up: 200, down: 100 }))
      : [],
    topLinks: reactions ? [{ label: 'Guia', clicks: 300 }] : [],
    durationMin: Math.round(points / 6),
  };
  return {
    room: {
      id: 'demo',
      code: 'ABCD',
      deckId: 'deck',
      deckTitle: 'Palestra de exemplo',
      status: 'ended',
      createdAt: startedAt,
      endedAt: startedAt + points * 10_000,
      linksUntil: startedAt,
      summary: summary ? numbers : null,
    },
    summary: summary ? numbers : null,
    ...(full && {
      full: {
        startedAt,
        stepSeconds: 10,
        slides: Array.from({ length: slides }, (_, i) => ({
          n: i + 1,
          enteredAt: startedAt,
          seconds: 3600 + i,
          reactions: reactions * 1000,
          clicks: reactions,
        })),
        timeline: Array.from({ length: points }, (_, i) => ({
          t: i * 10,
          reactions,
          connected: reactions ? 300 : 0,
        })),
        links: reactions
          ? Array.from({ length: 40 }, (_, i) => ({
              id: `l${i}`,
              slide: (i % slides) + 1,
              label: `Umrotulomuitocompridosemespaçosparaquebrar${'x'.repeat(70)}${i}`,
              clicks: 300 - i,
            }))
          : [],
      },
    }),
  };
}

test('[S4][S6] the report holds up in every state', async ({ browser, request }) => {
  test.setTimeout(150_000);
  const painel = await Painel.open(browser);
  const { page } = painel;
  await painel.signIn(await newOwner(request));

  let body: ReturnType<typeof answer> = answer();
  await page.route('**/api/rooms/demo/report', (route) => route.fulfill({ json: body }));
  const show = async (next: ReturnType<typeof answer>) => {
    body = next;
    await page.goto('/app/r/demo');
  };

  // Recorded before there was a report.
  await show(answer({ full: false }));
  await expect(page.getByText('não tem relatório detalhado')).toBeVisible();
  await expect(painel.button('Exportar JSON')).toHaveCount(0);
  await expectSound(page, 'old room');

  // Still being written.
  await show(answer({ full: false, summary: false }));
  await expect(painel.heading('Fechando os números')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Relatório completo' })).toHaveCount(0);

  // One slide, nobody, nothing.
  await show(answer());
  await expect(page.getByText('Ninguém reagiu nesta palestra.').first()).toBeVisible();
  await expect(page.getByText('Não houve votação.')).toBeVisible();
  await expect(page.getByText('Esta palestra não tinha links.')).toBeVisible();
  await expectSound(page, 'one slide, no reaction');

  // A full deck and a talk of eight hours.
  await show(answer({ slides: 120, points: 2880, reactions: 3 }));
  await expect(page.getByRole('img', { name: /^Tempo em cada slide/ })).toBeVisible();
  await expect(page.getByText('Cada coluna ou linha cobre 4 min')).not.toHaveCount(0);
  expect(await tableRows(page, 'Ver os slides em tabela')).toHaveLength(120);
  expect(await tableRows(page, 'Ver a linha do tempo em tabela')).toHaveLength(120);
  // The pointer tells the column under it.
  const time = page.locator('figure').filter({ hasText: 'Tempo em cada slide' });
  await time.locator('svg').hover({ position: { x: 2, y: 20 } });
  await expect(time.locator('figcaption p')).toHaveText(/^Slide 1: 1\sh 00\smin$/);
  await expectSound(page, 'long talk');

  // English fits too.
  await page.addInitScript(() => localStorage.setItem('slidezap.locale', 'en'));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Full report' })).toBeVisible();
  await expectSound(page, 'long talk, english');
  expect(painel.errors).toEqual([]);
  await painel.close();
});
