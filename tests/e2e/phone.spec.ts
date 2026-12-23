/*
 * The slides drawn for the phones: chosen by the presenter after the upload, seen by the audience
 * on narrow screens only. The big screen never changes.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  PALETTES,
  PHONE_LAYOUTS,
  PLAIN_COLORS,
  type DeckPhone,
  type PhoneContent,
} from '../../packages/protocol/src/phone.ts';
import { makeTestPdf } from '../../scripts/make-test-pdf.mjs';
import { newOwner } from './support/account.ts';
import { closeImageBrowser } from './support/images.ts';
import { Plateia, Remoto, Telao } from './support/pages.ts';
import { layoutProblems, Painel, pdfFile } from './support/panel.ts';
import { openRoomFor, openTestRoom, prepareDeck, SLIDE_TITLES } from './support/room.ts';

const CHOICE = 'Como a plateia vai ver no celular?';
const EDITOR = 'Confira os links que achamos no PDF';

test.afterAll(closeImageBrowser);

/** The drawing of a slide, as opposed to its picture. */
const drawing = (page: Page) => page.locator('article');

async function seriousProblems(page: Page, where: string): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations
    .filter(({ impact }) => impact === 'serious' || impact === 'critical')
    .map(({ id, nodes }) => `${where}: ${id} on ${nodes[0]?.target.join(' ')}`);
}

const contents: PhoneContent[] = [
  { kind: 'cover', title: 'Cidades que respiram', subtitle: 'Encontro fictício de urbanismo' },
  {
    kind: 'topics',
    title: 'Onde falta sombra',
    items: [{ text: 'Pontos de ônibus' }, { text: 'Pátios de escola' }, { text: 'Feiras' }],
  },
  { kind: 'number', title: 'A rua como sala', value: '68%', text: 'das pessoas param na sombra' },
  {
    kind: 'table',
    title: 'Água que volta ao chão',
    head: ['Bairro', 'Antes', 'Depois'],
    rows: [
      { name: 'Centro', cells: ['12%', '31%'] },
      { name: 'Vila Nova', cells: ['20%', '44%'] },
    ],
  },
  {
    kind: 'chart',
    title: 'Calçadas largas',
    points: [
      { name: '2023', value: 4, label: '4 km' },
      { name: '2024', value: 9, label: '9 km' },
      { name: '2025', value: 15, label: '15 km' },
    ],
  },
  {
    kind: 'quote',
    text: 'A sombra é o primeiro banco da praça.',
    author: 'Moradora fictícia',
  },
];
const drawn = (over: Partial<DeckPhone> = {}): DeckPhone => ({
  layout: 'poster',
  palette: 'slides',
  own: PLAIN_COLORS,
  slides: contents.map((content, at) => ({ n: at + 1, content })),
  pictures: [],
  ...over,
});

test('after the upload the presenter chooses a layout, and only the phones change', async ({
  browser,
  request,
}) => {
  test.setTimeout(150_000);
  const owner = await newOwner(request);
  const painel = await Painel.open(browser);
  const { page } = painel;
  await painel.signIn(owner);
  await painel.choose(
    painel.button('Escolher arquivo'),
    pdfFile('Arborização urbana.pdf', await makeTestPdf({ pages: 5 })),
  );
  await expect(painel.heading(CHOICE)).toBeVisible({ timeout: 45_000 });
  await expect(page.getByText('4 de 5 slides adaptados.')).toBeVisible();

  await test.step('the slide without text goes as a picture, and the screen says why', async () => {
    const phone = page.getByRole('group', { name: 'No celular' });
    await expect(page.getByText('Este slide vai como foto.')).toBeVisible();
    await expect(phone.locator('article')).toHaveCount(0);
    await page.getByRole('button', { name: 'Slide 2: Escolha das espécies' }).click();
    await expect(phone.getByRole('heading', { name: 'Escolha das espécies' })).toBeVisible();
    await expect(phone.locator('article')).toBeVisible();
  });

  await test.step('a layout, a palette and one slide kept as a picture', async () => {
    await page.getByRole('radio', { name: /^Blocos/ }).check({ force: true });
    await page.getByRole('radio', { name: /^Carnaval/ }).check({ force: true });
    await expect(page.locator('.ph-tiles')).toBeVisible();
    await expect
      .poll(() =>
        page
          .locator('article')
          .evaluate((node) => getComputedStyle(node).getPropertyValue('--strong')),
      )
      .toBe(PALETTES.carnival.strong);
    await page.getByRole('button', { name: 'Slide 3: Cuidados no primeiro ano' }).click();
    await page.getByRole('switch', { name: 'Mostrar este slide como foto' }).locator('..').click();
    await expect(page.getByText('3 de 5 slides adaptados.')).toBeVisible();
    await painel.button('Usar no celular').click();
    await expect(painel.heading(EDITOR)).toBeVisible();
  });

  await test.step('the choice is there when coming back', async () => {
    await page.getByRole('link', { name: 'Ver no celular' }).click();
    await expect(painel.heading(CHOICE)).toBeVisible();
    await expect(page.getByRole('radio', { name: /^Blocos.*Em uso/ })).toBeChecked();
    await expect(page.getByRole('radio', { name: /^Carnaval/ })).toBeChecked();
    await expect(page.getByText('3 de 5 slides adaptados.')).toBeVisible();
    await page.getByRole('link', { name: 'Voltar aos links e notas' }).click();
    await expect(painel.heading(EDITOR)).toBeVisible();
  });

  const titles = [
    'Arborização urbana',
    'Escolha das espécies',
    'Cuidados no primeiro ano',
    'Sombra e temperatura',
    'Calçadas e raízes',
  ];
  const room = await openRoomFor(request, owner, {
    id: page.url().split('/').at(-1) ?? '',
    title: 'Arborização urbana',
    total: 5,
    links: [],
    titleOf: (n) => titles[n - 1] ?? '',
  });
  const [telao, remoto, phone, tablet] = await Promise.all([
    Telao.open(browser),
    Remoto.open(browser),
    Plateia.open(browser, { reducedMotion: 'reduce' }),
    Plateia.open(browser, { viewport: { width: 1024, height: 768 } }),
  ]);
  await Promise.all([telao.pair(room), remoto.scan(room), phone.enter(room), tablet.enter(room)]);

  await test.step('the phone draws the slide; the wall and the wide screen show the picture', async () => {
    await phone.expectSlideImage(1, room.titleOf(1));
    await remoto.next();
    await expect(drawing(phone.page)).toBeVisible();
    await expect(
      phone.page.getByRole('heading', { level: 1, name: 'Slide 2: Escolha das espécies' }),
    ).toBeVisible();
    await expect(drawing(phone.page)).toContainText('Uma rua arborizada fica mais fresca');
    expect(await layoutProblems(phone.page)).toEqual([]);
    await telao.expectSlideImage(2, room.titleOf(2));
    await tablet.expectSlideImage(2, room.titleOf(2));
    await expect(drawing(tablet.page)).toHaveCount(0);
    await expect(drawing(telao.page)).toHaveCount(0);
  });

  await test.step('the original is one touch away, and the focus comes back', async () => {
    const original = phone.page.getByRole('button', { name: 'Ver o slide original' });
    await original.click();
    const dialog = phone.page.getByRole('dialog');
    await expect(dialog.getByRole('img', { name: /Escolha das espécies/ })).toBeVisible();
    await phone.page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(original).toBeFocused();
  });

  await test.step('the slide kept as a picture is one', async () => {
    await remoto.next();
    await phone.expectSlideImage(3, room.titleOf(3));
    await expect(drawing(phone.page)).toHaveCount(0);
    await remoto.next();
    await expect(drawing(phone.page)).toBeVisible();
  });

  await test.step('a black screen takes the words away too', async () => {
    await remoto.tap(remoto.blackout);
    await phone.expectBlack(true);
    await expect(drawing(phone.page)).toHaveCount(0);
    await expect(phone.page.getByText('Uma rua arborizada fica mais fresca')).toHaveCount(0);
    await remoto.tap(remoto.blackout);
    await expect(drawing(phone.page)).toBeVisible();
  });

  for (const screen of [telao, remoto, phone, tablet]) {
    expect(screen.errors).toEqual([]);
    await screen.close();
  }
  expect(painel.errors).toEqual([]);
  await painel.close();
});

test('a presentation sent before this existed is read again from the same PDF', async ({
  browser,
  request,
}) => {
  const owner = await newOwner(request);
  const deck = await prepareDeck(request, owner, { slideTitles: SLIDE_TITLES.slice(0, 4) });
  const painel = await Painel.open(browser);
  const { page } = painel;
  await painel.signIn(owner);
  await page.goto(`/app/d/${deck.id}/celular`);
  await expect(page.getByRole('heading', { name: 'Falta ler o texto dos slides' })).toBeVisible();

  const pdf = async (pages: number) => pdfFile('Outra.pdf', await makeTestPdf({ pages }));
  await painel.choose(painel.button('Escolher o PDF'), await pdf(3));
  await expect(page.getByRole('alert')).toContainText('3 páginas');

  await painel.choose(painel.button('Escolher o PDF'), await pdf(4));
  await expect(page.getByRole('alert')).toContainText('parece ser de outra apresentação');
  await painel.button('Usar este PDF mesmo assim').click();
  await expect(page.getByText('3 de 4 slides adaptados.')).toBeVisible();

  // Nothing was chosen, so nothing changes for the audience.
  await page.getByRole('link', { name: 'Decidir depois' }).click();
  await expect(painel.heading(EDITOR)).toBeVisible();
  const room = await openRoomFor(request, owner, deck);
  const phone = await Plateia.open(browser);
  await phone.enter(room);
  await phone.expectSlideImage(1, room.titleOf(1));
  await expect(drawing(phone.page)).toHaveCount(0);

  expect(painel.errors).toEqual([]);
  await Promise.all([painel.close(), phone.close()]);
});

test('the choice screen fits every width and passes axe', async ({ browser, request }) => {
  const problems: string[] = [];
  const owner = await newOwner(request);
  const deck = await prepareDeck(request, owner, {
    slideTitles: SLIDE_TITLES.slice(0, 6),
    phone: drawn(),
  });
  const painel = await Painel.open(browser);
  await painel.signIn(owner);
  await painel.page.goto(`/app/d/${deck.id}/celular`);
  await expect(painel.page.locator('.ph-poster')).toBeVisible();
  for (const width of [1280, 800, 390]) {
    await painel.page.setViewportSize({ width, height: 800 });
    const where = `choice at ${width}`;
    problems.push(...(await layoutProblems(painel.page)).map((each) => `${where}: ${each}`));
    problems.push(...(await seriousProblems(painel.page, where)));
  }
  await painel.close();
  expect(problems).toEqual([]);
});

for (const layout of PHONE_LAYOUTS) {
  test(`the layout ${layout} fits narrow phones and passes axe in the room`, async ({
    browser,
    request,
  }) => {
    const problems: string[] = [];
    const room = await openTestRoom(request, {
      phone: drawn({ layout, palette: layout === 'focus' ? 'ocean' : 'slides' }),
    });
    const [phone, remoto] = await Promise.all([
      // Nothing half way in when it is measured.
      Plateia.open(browser, { reducedMotion: 'reduce' }),
      Remoto.open(browser),
    ]);
    await Promise.all([phone.page.goto(`/j/${room.code}`), remoto.scan(room)]);
    for (const [at] of contents.entries()) {
      if (at > 0) await remoto.next();
      const heading = phone.page.getByRole('heading', { level: 1 });
      await expect(heading).toHaveAccessibleName(new RegExp(`^Slide ${at + 1}:`));
      await expect(phone.page.locator(`.ph-${layout}`)).toBeVisible();
      for (const width of [390, 320]) {
        await phone.page.setViewportSize({ width, height: 760 });
        const where = `${layout}, slide ${at + 1} at ${width}`;
        problems.push(...(await layoutProblems(phone.page)).map((each) => `${where}: ${each}`));
      }
      problems.push(...(await seriousProblems(phone.page, `${layout}, slide ${at + 1}`)));
    }
    expect(phone.errors).toEqual([]);
    await Promise.all([phone.close(), remoto.close()]);
    expect(problems).toEqual([]);
  });
}
