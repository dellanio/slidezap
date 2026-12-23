/*
 * Taking the slides home: the presenter allows it before sending the PDF, and the phones make the
 * file once the talk is over.
 */
import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { PDFDocument, PDFName, PDFRawStream, type PDFDict } from 'pdf-lib';
import { makeTestPdf } from '../../scripts/make-test-pdf.mjs';
import { newOwner } from './support/account.ts';
import { closeImageBrowser } from './support/images.ts';
import { Plateia, Remoto } from './support/pages.ts';
import { layoutProblems, Painel, pdfFile } from './support/panel.ts';
import { openTestRoom } from './support/room.ts';

const PERMISSION = 'A plateia pode baixar os slides no fim da palestra';
const TAKE = 'Baixar os slides em PDF';

test.afterAll(closeImageBrowser);

const takeButton = (page: Page) => page.getByRole('button', { name: TAKE });

/** Taps the button and opens the file that reaches the phone. */
async function takeSlides(page: Page): Promise<{ name: string; file: PDFDocument }> {
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 30_000 }),
    takeButton(page).click(),
  ]);
  const file = await PDFDocument.load(await readFile(await download.path()), {
    updateMetadata: false,
  });
  return { name: download.suggestedFilename(), file };
}

function pictureOf(file: PDFDocument, page: number): PDFRawStream {
  const drawn = file.getPage(page).node.Resources()?.lookup(PDFName.of('XObject')) as PDFDict;
  return drawn.lookup(PDFName.of('Im')) as PDFRawStream;
}

test('the audience takes home the slides that were shown @webkit', async ({ browser, request }) => {
  const room = await openTestRoom(request, {
    title: 'Sombra: por onde começar?',
    download: true,
  });
  const plateia = await Plateia.open(browser);
  const remoto = await Remoto.open(browser);
  await Promise.all([plateia.enter(room), remoto.scan(room)]);
  await remoto.next();
  await remoto.next();
  await plateia.expectSlide(3, room);
  await expect(takeButton(plateia.page)).toHaveCount(0);
  await remoto.end();
  await plateia.expectLinksPage(room, 3);

  await test.step('three of the six slides, whole and in order', async () => {
    const { name, file } = await takeSlides(plateia.page);
    // WebKit may write the spaces of a name as underscores.
    expect(name.replaceAll('_', ' ')).toBe('Sombra por onde começar.pdf');
    expect(file.getTitle()).toBe('Sombra: por onde começar?');
    expect(file.getPages().map((page) => page.getSize())).toEqual(
      Array.from({ length: 3 }, () => ({ width: 960, height: 540 })),
    );
    const pictures = [0, 1, 2].map((page) => Buffer.from(pictureOf(file, page).contents));
    for (const picture of pictures) {
      expect(picture.subarray(0, 3).toString('hex'), 'a JPEG').toBe('ffd8ff');
      expect(picture.length).toBeGreaterThan(10_000);
    }
    expect(new Set(pictures.map((picture) => picture.toString('base64'))).size).toBe(3);
    await expect(plateia.page.getByText('PDF pronto.')).toBeVisible();
    await expect(plateia.page.getByRole('link', { name: 'Salvar o PDF' })).toBeFocused();
  });

  await test.step('somebody who opens the link later can take them too', async () => {
    const late = await Plateia.open(browser);
    await late.page.goto(`/j/${room.code}`);
    await expect(takeButton(late.page)).toBeVisible();
    expect(await layoutProblems(late.page)).toEqual([]);
    const { violations } = await new AxeBuilder({ page: late.page }).analyze();
    const serious = violations.filter(({ impact }) => /serious|critical/.test(impact ?? ''));
    expect(serious.map(({ id }) => id)).toEqual([]);

    // Without a network it says so, and works when asked again.
    await late.page.route('**/img/**', (route) => route.abort('internetdisconnected'));
    await takeButton(late.page).click();
    await expect(late.page.getByText('Não deu para montar o PDF.')).toBeVisible();
    await late.page.unroute('**/img/**');
    expect((await takeSlides(late.page)).file.getPageCount()).toBe(3);
    expect(late.errors).toEqual([]);
    await late.close();
  });
  expect(plateia.errors).toEqual([]);
  await Promise.all([plateia.close(), remoto.close()]);
});

test('nothing to take when the presenter did not allow it', async ({ browser, request }) => {
  const room = await openTestRoom(request, { download: false });
  const plateia = await Plateia.open(browser);
  const remoto = await Remoto.open(browser);
  await Promise.all([plateia.enter(room), remoto.scan(room)]);
  await remoto.end();
  await plateia.expectLinksPage(room, 1);
  await expect(plateia.page.getByText('Baixar')).toHaveCount(0);
  await Promise.all([plateia.close(), remoto.close()]);
});

test('the presenter is asked before sending the PDF, and may change the answer', async ({
  browser,
  request,
}) => {
  const owner = await newOwner(request);
  const painel = await Painel.open(browser);
  const { page } = painel;
  await painel.signIn(owner);
  const permission = page.getByRole('checkbox', { name: PERMISSION });
  const setting = page.getByRole('checkbox', { name: 'A plateia pode baixar os slides' });
  const send = async (name: string) => {
    const pdf = pdfFile(name, await makeTestPdf({ pages: 2 }));
    await painel.choose(painel.button('Escolher arquivo'), pdf);
    await painel.decidePhoneLater();
    await page.getByRole('tab', { name: 'Ajustes' }).click();
  };

  // Already ticked, for whoever just sends the file.
  await expect(permission).toBeChecked();
  await send('Primeira.pdf');
  await expect(setting).toBeChecked();

  await page.goto('/app');
  await permission.uncheck();
  await send('Segunda.pdf');
  await expect(setting).not.toBeChecked();
  await setting.check();
  await painel.button('Salvar').click();
  await expect(page.getByText('Alterações salvas.')).toBeVisible();
  await page.reload();
  await page.getByRole('tab', { name: 'Ajustes' }).click();
  await expect(setting).toBeChecked();
  expect(painel.errors).toEqual([]);
  await painel.close();
});
