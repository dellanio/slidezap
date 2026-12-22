/*
 * The live quiz on its three screens: the wall, the phone of the presenter and the phones of the
 * audience, from the lobby to the podium and the report.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { apiJson } from './support/account.ts';
import { closeImageBrowser } from './support/images.ts';
import {
  blockWebSockets,
  cuttableNetwork,
  Plateia,
  Remoto,
  Screen,
  Telao,
} from './support/pages.ts';
import {
  expectNoSidewaysScroll,
  expectNothingCut,
  join,
  openQuizRoom,
  option,
  panel,
  QUIZ_MARKS,
  received,
  ROUNDS,
  scripts,
  title,
  type Frame,
  type TestRound,
} from './support/quiz.ts';
import { openTestRoom, type TestRoom } from './support/room.ts';

test.afterAll(closeImageBrowser);

async function picture(page: Page, name: string): Promise<void> {
  await page.screenshot({ path: test.info().outputPath(`quiz-${name}.png`) });
}

function expectNoPageErrors(...screens: Screen[]): void {
  expect(screens.flatMap((screen) => screen.errors)).toEqual([]);
}

async function close(...screens: Screen[]): Promise<void> {
  expectNoPageErrors(...screens);
  await Promise.all(screens.map((screen) => screen.close()));
}

/** The wall and the remote of a room that is on air. */
async function stage(browser: Browser, room: TestRoom) {
  const telao = await Telao.open(browser);
  const wall = received(telao);
  await telao.pair(room);
  const remoto = await Remoto.open(browser);
  const hand = received(remoto);
  await remoto.scan(room);
  return { telao, wall, remoto, hand };
}

async function phone(browser: Browser, room: TestRoom) {
  const plateia = await Plateia.open(browser);
  const heard = received(plateia);
  await plateia.enter(room);
  return { plateia, heard };
}

/** Sends each answer a second time, with another choice, as a tampered phone could. */
async function answersTwice(screen: Screen): Promise<void> {
  await screen.page.routeWebSocket(/\/ws\//, (socket) => {
    const server = socket.connectToServer();
    socket.onMessage((message) => {
      server.send(message);
      if (typeof message !== 'string' || !message.includes('"quizAnswer"')) return;
      const answer = JSON.parse(message) as { choice: number };
      server.send(JSON.stringify({ ...answer, choice: answer.choice === 0 ? 1 : 0 }));
    });
    server.onMessage((message) => socket.send(message));
  });
}

/**
 * Nothing of the answer of a question reaches any device before its reveal: not the right
 * option, not the distribution, not what was earned, and no score that already moved.
 */
function expectNoSecrets(frames: readonly Frame[], score?: number): void {
  expect(frames.length).toBeGreaterThan(0);
  const quiz = frames.filter((frame) => frame.type.startsWith('quiz'));
  expect(quiz.map((frame) => frame.type)).not.toContain('quizReveal');
  expect(quiz.map((frame) => frame.type)).not.toContain('quizPodium');
  expect(JSON.stringify(frames)).not.toMatch(/"(correct|counts|points|top|places)":/);
  if (score === undefined) return;
  for (const frame of quiz.filter((each) => each.type === 'quizStanding')) {
    expect(frame['me']).toMatchObject({ score });
  }
}

const gained = async (plateia: Plateia): Promise<number> =>
  Number(/\d+/.exec(await plateia.page.locator('.ganho').innerText())?.[0]);

test('[quiz] three rounds on the wall, the remote and three phones, up to the report', async ({
  browser,
  request,
}) => {
  test.setTimeout(150_000);
  const room = await openQuizRoom(request);
  const telao = await Telao.open(browser);
  const wall = received(telao);
  const wallScripts = scripts(telao);
  await telao.pair(room);
  const remoto = await Remoto.open(browser);
  const hand = received(remoto);
  const handScripts = scripts(remoto);
  await remoto.scan(room);
  const controls = panel(remoto);

  const ana = await Plateia.open(browser);
  await answersTwice(ana);
  const anaHeard = received(ana);
  const anaScripts = scripts(ana);
  await ana.enter(room);
  const bia = await Plateia.open(browser);
  const network = await cuttableNetwork(bia);
  const biaHeard = received(bia);
  await bia.enter(room);
  const { plateia: caio, heard: caioHeard } = await phone(browser, room);
  const phones = [ana, bia, caio];
  const everyone = [wall, hand, anaHeard, biaHeard, caioHeard];

  // The quiz takes the place of the slide on the wall, and the phones ask for a nickname.
  await expect(controls.bar).toHaveText(/Quiz\s*3 perguntas/);
  await controls.open();
  await controls.tap('Iniciar quiz');
  await expect(
    telao.page.getByText('Escolha um apelido no celular', { exact: true }),
  ).toBeVisible();
  await expect(telao.page.getByRole('img', { name: 'QR para entrar no quiz' })).toBeVisible();
  for (const each of phones) await expect(title(each.page, 'Escolha um apelido')).toBeVisible();

  await join(ana, 'Ana Teste');
  await expect(remoto.page.getByText('1 jogador', { exact: true })).toBeVisible();
  const nickname = bia.page.getByLabel('Apelido');
  const enter = bia.page.getByRole('button', { name: 'Entrar no quiz' });
  for (const [nick, problem] of [
    ['ab', 'Use de 3 a 16 letras, números ou espaços.'],
    ['ana teste', 'Esse apelido já está em uso. Escolha outro.'],
    ['@@@@', 'Use de 3 a 16 letras, números ou espaços.'],
    ['P0rra', 'Esse apelido não é permitido. Escolha outro.'],
  ] as const) {
    await nickname.fill(nick);
    await enter.click();
    await expect(bia.page.getByText(problem)).toBeVisible();
  }
  await join(bia, 'Bia Teste');
  await join(caio, 'Caio Teste');
  await expect(remoto.page.getByText('3 jogadores', { exact: true })).toBeVisible();

  // ---------------------------------------------------------- first question
  for (const frames of everyone) expectNoSecrets(frames, 0);
  await controls.tap('Começar as perguntas');
  for (const screen of [telao, remoto, ...phones]) {
    await expect(screen.page.getByText(ROUNDS[0]!.question).first()).toBeVisible();
  }
  await expect(telao.page.getByRole('timer')).toHaveText(/^\s*(90|8\d)\s*$/);
  await option(ana, 'B', 'Sibipiruna').click();
  await expect(ana.page.getByText('Resposta registrada. Não dá para trocar.')).toBeVisible();
  await expect(option(ana, 'B', 'Sibipiruna')).toHaveAttribute('aria-pressed', 'true');
  // Neither a second tap nor the second frame of the proxy changes it.
  await option(ana, 'A', 'Ipê amarelo').click({ force: true });
  await expect(option(ana, 'A', 'Ipê amarelo')).toHaveAttribute('aria-pressed', 'false');
  await option(bia, 'A', 'Ipê amarelo').click();
  await expect(remoto.page.getByText('2 respostas', { exact: true })).toBeVisible();
  for (const frames of everyone) expectNoSecrets(frames, 0);

  // The clock is still running: the remote asks before revealing.
  await controls.reveal();
  await expect(telao.page.locator('.quiz-telao li.certa')).toContainText('Sibipiruna');
  await expect(telao.page.locator('.quiz-telao li.certa')).toContainText('Certa');
  await expect(telao.page.locator('.quiz-telao .placar li')).toContainText(['Ana Teste']);
  await expect(remoto.page.locator('.quiz-remoto .placar li')).toContainText(['Ana Teste']);
  await expect(title(ana.page, 'Você acertou!')).toBeVisible();
  await expect(title(bia.page, 'Você errou')).toBeVisible();
  await expect(title(caio.page, 'Sem resposta')).toBeVisible();
  const first = await gained(ana);
  expect(first).toBeGreaterThanOrEqual(100);
  expect(first).toBeLessThanOrEqual(150);
  await expect(ana.page.getByText(`Você está em 1º lugar com ${first} pontos.`)).toBeVisible();
  for (const each of [bia, caio]) {
    await expect(each.page.locator('body')).not.toContainText('Ana Teste');
  }

  // ---------------------------------------------------------- second question
  let marks = everyone.map((frames) => frames.length);
  const since = () => everyone.map((frames, i) => frames.slice(marks[i]));
  await controls.tap('Abrir a próxima pergunta');
  for (const screen of [telao, ...phones]) {
    await expect(screen.page.getByText(ROUNDS[1]!.question).first()).toBeVisible();
  }
  await controls.tap('Pausar');
  await expect(telao.page.getByRole('timer')).toContainText('Pausado');
  await expect(ana.page.getByText('O apresentador pausou. Aguarde.')).toBeVisible();
  await expect(option(ana, 'A', 'Doze')).toHaveAttribute('aria-disabled', 'true');
  await controls.tap('Retomar');
  await expect(option(ana, 'A', 'Doze')).toHaveAttribute('aria-disabled', 'false');

  await option(bia, 'A', 'Doze').click();
  await expect(bia.page.getByText('Resposta registrada. Não dá para trocar.')).toBeVisible();
  // One phone loses the network, the wall and the remote reload: all come back to the question.
  await network.cut();
  await network.restore();
  await telao.page.reload();
  await expect(telao.page.getByText(ROUNDS[1]!.question).first()).toBeVisible();
  await remoto.page.reload();
  await expect(title(remoto.page, 'Quiz')).toBeVisible();
  await expect(remoto.page.getByText(ROUNDS[1]!.question).first()).toBeVisible();
  await expect(bia.page.getByText('Resposta registrada. Não dá para trocar.')).toBeVisible({
    timeout: 20_000,
  });
  await expect(option(bia, 'A', 'Doze')).toHaveAttribute('aria-pressed', 'true');

  await option(ana, 'A', 'Doze').click();
  await option(caio, 'B', 'Quarenta').click();
  await expect(remoto.page.getByText('3 respostas', { exact: true })).toBeVisible();
  const [wallNow, handNow, anaNow, biaNow, caioNow] = since() as [
    Frame[],
    Frame[],
    Frame[],
    Frame[],
    Frame[],
  ];
  for (const frames of [wallNow, handNow]) expectNoSecrets(frames);
  expectNoSecrets(anaNow, first);
  for (const frames of [biaNow, caioNow]) expectNoSecrets(frames, 0);
  await controls.reveal();
  for (const each of [ana, bia]) await expect(title(each.page, 'Você acertou!')).toBeVisible();
  await expect(title(caio.page, 'Você errou')).toBeVisible();

  // Whoever plays and went to the slides is brought back by the next question.
  await ana.page.getByRole('button', { name: 'Ver os slides' }).click();
  await ana.expectSlide(1, room);
  await expect(ana.page.getByRole('button', { name: /Quiz em andamento/ })).toBeFocused();

  // ---------------------------------------------------------- third question
  marks = everyone.map((frames) => frames.length);
  await controls.tap('Abrir a próxima pergunta');
  await expect(title(ana.page, ROUNDS[2]!.question)).toBeVisible();
  await option(bia, 'C', 'Árvore grande').click();
  await option(ana, 'A', 'Asfalto novo').click();
  await expect(remoto.page.getByText('2 respostas', { exact: true })).toBeVisible();
  const third = since();
  expectNoSecrets(third[0]!);
  expectNoSecrets(third[1]!);
  await controls.reveal();
  await expect(title(bia.page, 'Você acertou!')).toBeVisible();

  // ---------------------------------------------------------- podium and report
  await controls.tap('Ver o pódio');
  const podium = telao.page.locator('.quiz-telao .podio li');
  await expect(podium).toHaveCount(2);
  await expect(podium.filter({ hasText: 'Ana Teste' })).toBeVisible();
  await expect(podium.filter({ hasText: 'Bia Teste' })).toBeVisible();
  for (const each of phones) {
    await expect(title(each.page, 'Pódio')).toBeVisible();
    await expect(each.page.locator('.quiz-celular')).toContainText('Ana Teste');
  }
  await expect(ana.page.getByText(/Você ficou em [12]º lugar/)).toBeVisible();

  await controls.leave();
  await expect(remoto.forward).toBeVisible();
  await telao.expectSlideImage(1, room.titleOf(1));
  for (const each of phones) await each.expectSlide(1, room);

  // The screens of the quiz were downloaded here, and only as scripts of their own.
  for (const seen of [wallScripts, handScripts, anaScripts]) {
    expect((await Promise.all(seen)).some((text) => QUIZ_MARKS.test(text))).toBe(true);
  }

  await apiJson(request, room.owner, 'POST', `/api/rooms/${room.id}/end`);
  const report = await apiJson<{
    full?: { quiz?: { players: number; rounds: { correct: number; counts: number[] }[] } };
  }>(request, room.owner, 'GET', `/api/rooms/${room.id}/report`);
  expect(report.full?.quiz?.players).toBe(3);
  expect(report.full?.quiz?.rounds.map(({ correct, counts }) => ({ correct, counts }))).toEqual([
    { correct: 1, counts: [1, 1, 0] },
    { correct: 0, counts: [2, 1] },
    { correct: 2, counts: [1, 0, 1, 0] },
  ]);

  await close(telao, remoto, ...phones);
});

/** Each new sentence of the live region of a page, from now on. */
async function spoken(page: Page): Promise<() => Promise<string[]>> {
  await page.evaluate(() => {
    const said: string[] = [];
    Object.assign(window, { said });
    new MutationObserver(() => {
      const text = document.querySelector('.quiz-celular [aria-live]')?.textContent ?? '';
      if (text && said.at(-1) !== text) said.push(text);
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  return () => page.evaluate(() => (window as unknown as { said: string[] }).said);
}

test('[quiz] a question closes by itself, and is read out three times only @webkit', async ({
  browser,
  request,
}) => {
  const short: TestRound = { ...ROUNDS[0]!, seconds: 7 };
  const room = await openQuizRoom(request, { rounds: [short], podium: 1 });
  const { telao, remoto } = await stage(browser, room);
  const controls = panel(remoto);
  const { plateia } = await phone(browser, room);
  const sent: string[] = [];
  plateia.page.on('websocket', (socket) =>
    socket.on('framesent', ({ payload }) => void sent.push(String(payload))),
  );
  await plateia.page.reload();
  const { plateia: onlooker } = await phone(browser, room);
  await controls.open();
  await controls.tap('Iniciar quiz');
  await join(plateia, 'Ana Teste');
  const said = await spoken(plateia.page);
  // Whoever does not want to play goes back to the slides, and may come back.
  await onlooker.page.getByRole('button', { name: 'Ver os slides' }).click();
  await onlooker.expectSlide(1, room);
  const back = onlooker.page.getByRole('button', { name: /Quiz em andamento/ });
  await expect(back).toBeVisible();

  await controls.tap('Começar as perguntas');
  for (const screen of [telao, remoto, plateia]) {
    await expect(screen.page.getByRole('timer')).toContainText('Tempo esgotado', {
      timeout: 15_000,
    });
  }
  // The question did not pull the onlooker in.
  await onlooker.expectSlide(1, room);
  await back.click();
  await expect(title(onlooker.page, 'Escolha um apelido')).toBeFocused();
  await onlooker.page.getByRole('button', { name: 'Ver os slides' }).click();
  await expect(plateia.page.getByText('Você não respondeu a tempo.')).toBeVisible();
  await expect(option(plateia, 'B', 'Sibipiruna')).toHaveAttribute('aria-disabled', 'true');
  await option(plateia, 'B', 'Sibipiruna').click({ force: true });
  expect(sent.filter((frame) => frame.includes('quizAnswer'))).toEqual([]);
  expect(await said()).toEqual([
    expect.stringMatching(/^Pergunta 1 de 1, 7 segundos\./),
    '5 segundos',
    'Tempo esgotado',
  ]);

  // With nothing left on the clock there is nothing to confirm.
  await controls.tap('Revelar resposta');
  await expect(title(plateia.page, 'Sem resposta')).toBeVisible();
  await controls.tap('Ver o pódio');
  await expect(telao.page.locator('.quiz-telao')).toContainText('Ninguém pontuou.');
  await expect(plateia.page.getByText('Ninguém pontuou.')).toBeVisible();
  await close(telao, remoto, plateia, onlooker);
});

test('[quiz] a room without a quiz hears nothing of it and downloads none of it', async ({
  browser,
  request,
}) => {
  const room = await openTestRoom(request);
  const telao = await Telao.open(browser);
  const remoto = await Remoto.open(browser);
  const plateia = await Plateia.open(browser);
  const screens = [telao, remoto, plateia];
  const frames = screens.map(received);
  const code = screens.map(scripts);
  await telao.pair(room);
  await remoto.scan(room);
  await plateia.enter(room);

  await remoto.next();
  await plateia.expectSlide(2, room);
  await remoto.tap(remoto.poll);
  await telao.expectScore(0, 0);
  await plateia.option('Concordo').click();
  await telao.expectScore(1, 0);

  await expect(remoto.page.getByRole('button', { name: /Quiz/ })).toHaveCount(0);
  for (const [i] of screens.entries()) {
    expect(frames[i]!.length).toBeGreaterThan(0);
    expect(frames[i]!.filter((frame) => frame.type.startsWith('quiz'))).toEqual([]);
    const texts = await Promise.all(code[i]!);
    expect(texts.length).toBeGreaterThan(0);
    expect(texts.filter((text) => QUIZ_MARKS.test(text))).toEqual([]);
  }
  await close(...screens);
});

/** How many pixels of the pointer canvas of the wall have anything on them. */
const painted = (telao: Telao): Promise<number> =>
  telao.page.locator('canvas.ponteiro').evaluate((node) => {
    const canvas = node as HTMLCanvasElement;
    const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
    let count = 0;
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i]) count += 1;
    return count;
  });

test('[quiz] the poll, the black screen, the large QR, the pointer and plain HTTP', async ({
  browser,
  request,
}) => {
  const room = await openQuizRoom(request);
  const { telao, remoto } = await stage(browser, room);
  const controls = panel(remoto);

  await remoto.tap(remoto.poll);
  await telao.expectScore(0, 0);
  await controls.open();
  await expect(remoto.page.getByText(/Há uma votação aberta/)).toBeVisible();
  await expect(controls.button('Iniciar quiz')).toBeDisabled();
  await controls.tap('Slides');
  await remoto.tap(remoto.poll);
  await controls.open();
  await controls.tap('Iniciar quiz');
  const lobby = telao.page.getByText('Escolha um apelido no celular', { exact: true });
  await expect(lobby).toBeVisible();

  // Back among the controls of the slides, everything that goes over the wall still does.
  await controls.tap('Slides');
  await expect(controls.bar).toHaveText(/Quiz em andamento\s*Voltar ao quiz/);
  await remoto.tap(remoto.blackout);
  await telao.expectBlack(true);
  await remoto.tap(remoto.blackout);
  await expect(lobby).toBeVisible();
  await remoto.tap(remoto.expandQr);
  await expect.poll(() => telao.largestQr()).toBeGreaterThan(560);
  await picture(telao.page, 'telao-qr-grande');
  await remoto.tap(remoto.expandQr);

  // No laser over the quiz.
  await remoto.page.getByRole('button', { name: 'Ponteiro' }).click();
  const pad = remoto.page.getByRole('application', { name: /^Área do ponteiro/ });
  const box = (await pad.boundingBox())!;
  await remoto.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await remoto.page.mouse.down();
  await telao.page.waitForTimeout(300);
  await expect(telao.page.locator('canvas.ponteiro')).toHaveCount(0);
  await remoto.page.mouse.up();
  await remoto.page.getByRole('button', { name: 'Desligar' }).click();

  // A phone on plain HTTP cannot play: it follows the slides as always.
  const plain = await Plateia.open(browser);
  await blockWebSockets(plain);
  await plain.enter(room);
  await remoto.next();
  await plain.expectSlide(2, room, 30_000);
  await expect(plain.page.locator('.quiz-celular')).toHaveCount(0);

  // Leaving gives the wall back to the slide where the talk is now, and the pointer works there.
  await controls.open();
  await controls.leave();
  await telao.expectSlide(2, room);
  await telao.expectSlideImage(2, room.titleOf(2));
  await expect(controls.bar).toHaveText(/Quiz\s*3 perguntas/);
  await remoto.page.getByRole('button', { name: 'Ponteiro' }).click();
  const again = (await pad.boundingBox())!;
  await remoto.page.mouse.move(again.x + again.width / 2, again.y + again.height / 2);
  await remoto.page.mouse.down();
  await expect.poll(() => painted(telao)).toBeGreaterThan(0);
  await remoto.page.mouse.up();
  await close(telao, remoto, plain);
});

/** A sentence of exactly `length` characters. */
const sentence = (start: string, length: number): string =>
  `${start} ${'muito sombreada e arborizada da cidade inventada '.repeat(8)}`.slice(0, length);

const LONG: TestRound = {
  id: 'longa',
  question: `${sentence('Qual é a rua', 199)}?`,
  options: ['Primeira', 'Segunda', 'Terceira', 'Quarta'].map((name) => sentence(`${name} rua`, 80)),
  correct: 2,
  seconds: 90,
  basePoints: 1000,
};

async function expectAccessible(page: Page, state: string): Promise<void> {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const grave = violations
    .filter((each) => each.impact === 'serious' || each.impact === 'critical')
    .map((each) => `${each.id}: ${each.nodes.map((node) => node.target.join(' ')).join(' | ')}`);
  expect.soft(grave, state).toEqual([]);
}

const WALLS = [
  { width: 1920, height: 1080 },
  { width: 1280, height: 720 },
];

for (const theme of ['ultravioleta', 'escura'] as const) {
  test(`[quiz] nothing is cut and axe finds nothing serious, theme ${theme}`, async ({
    browser,
    request,
  }) => {
    test.setTimeout(150_000);
    const room = await openQuizRoom(request, { rounds: [LONG, ROUNDS[1]!], podium: 5, theme });
    const telao = await Telao.open(browser);
    // The wall can also be told things, to show what a crowded podium looks like.
    let tell = (_: object) => {};
    await telao.page.routeWebSocket(/\/ws\//, (socket) => {
      const server = socket.connectToServer();
      server.onMessage((message) => socket.send(message));
      socket.onMessage((message) => server.send(message));
      tell = (frame) => socket.send(JSON.stringify(frame));
    });
    await telao.pair(room);
    const remoto = await Remoto.open(browser);
    await remoto.scan(room);
    const controls = panel(remoto);
    const { plateia } = await phone(browser, room);

    const check = async (state: string) => {
      for (const viewport of WALLS) {
        await telao.page.setViewportSize(viewport);
        await expectNothingCut(telao.page);
        await picture(telao.page, `telao-${state}-${viewport.width}-${theme}`);
      }
      for (const screen of [remoto, plateia]) {
        await expectNoSidewaysScroll(screen.page);
      }
      await picture(remoto.page, `remoto-${state}-${theme}`);
      await plateia.page.screenshot({
        path: test.info().outputPath(`quiz-plateia-${state}-${theme}.png`),
        fullPage: true,
      });
      for (const [screen, name] of [
        [telao, 'wall'],
        [remoto, 'remote'],
        [plateia, 'phone'],
      ] as const) {
        await expectAccessible(screen.page, `${theme} ${state} ${name}`);
      }
    };

    await controls.open();
    await picture(remoto.page, `remoto-inicio-${theme}`);
    await controls.tap('Iniciar quiz');
    await expect(title(plateia.page, 'Escolha um apelido')).toBeVisible();
    await check('lobby');
    await plateia.page.getByLabel('Apelido').fill('@@@@');
    await plateia.page.getByRole('button', { name: 'Entrar no quiz' }).click();
    await expect(plateia.page.getByText(/Use de 3 a 16/)).toBeVisible();
    await picture(plateia.page, `plateia-apelido-recusado-${theme}`);
    await join(plateia, 'WWWWWWWWWWWWWWWW');
    await picture(plateia.page, `plateia-pronto-${theme}`);

    await controls.tap('Começar as perguntas');
    await expect(title(plateia.page, LONG.question)).toBeVisible();
    await check('pergunta');
    await controls.tap('Pausar');
    await expect(telao.page.getByRole('timer')).toContainText('Pausado');
    await check('pausado');
    await controls.tap('Retomar');
    await option(plateia, 'C', 'Terceira').click();
    await expect(plateia.page.getByText(/Resposta registrada/)).toBeVisible();
    await check('respondida');
    await remoto.tap(controls.button('Revelar resposta'));
    await expect(remoto.page.getByRole('dialog')).toBeVisible();
    await picture(remoto.page, `remoto-confirmar-${theme}`);
    await expectAccessible(remoto.page, `${theme} confirmation`);
    await remoto.page.getByRole('button', { name: 'Sim, revelar' }).click();
    await expect(title(plateia.page, 'Você acertou!')).toBeVisible();
    await check('revelacao');

    await controls.tap('Abrir a próxima pergunta');
    await expect(title(plateia.page, ROUNDS[1]!.question)).toBeVisible();
    await check('duas-alternativas');
    await controls.reveal();
    await controls.tap('Ver o pódio');
    await expect(title(plateia.page, 'Pódio')).toBeVisible();
    await check('podio');

    // Eight tied for five places.
    tell({
      type: 'quizPodium',
      places: Array.from({ length: 8 }, (_, i) => ({
        place: i < 4 ? 1 : 5,
        nick: `${'W'.repeat(15)}${i}`,
        score: 1500,
      })),
    });
    await expect(telao.page.locator('.quiz-telao .podio li')).toHaveCount(8);
    for (const viewport of WALLS) {
      await telao.page.setViewportSize(viewport);
      await expectNothingCut(telao.page);
    }
    await picture(telao.page, `telao-podio-empates-${theme}`);
    await close(telao, remoto, plateia);
  });
}

/**
 * Words of a button that do not fit inside it, or buttons that do not fit in the window. A page
 * that scrolls, as that of a phone of the audience, is only held to its width.
 */
function spills(page: Page, scrolling = false): Promise<string[]> {
  return page.evaluate((scrolling) => {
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
      // A dialog taller than a phone lying down scrolls, and so does the middle of the quiz.
      const scrolls = scrolling || open !== null || button.closest('.meio') !== null;
      if (scrolls ? box.left < -0.5 || box.right > view.right + 0.5 : outside(box, view, 0.5)) {
        found.push(`"${name}" leaves the window`);
      }
      if (box.height < 43.5 || box.width < 43.5) {
        found.push(`"${name}" is ${Math.round(box.width)}x${Math.round(box.height)}`);
      }
      const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent?.trim()) continue;
        if (node.parentElement?.closest('.visualmente-oculto')) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const rect of range.getClientRects()) {
          if (outside(rect, box, 2)) found.push(`"${node.textContent.trim()}" spills of "${name}"`);
        }
      }
    }
    return found;
  }, scrolling);
}

/** The controls of the quiz that must be in sight without scrolling the page. */
function footerOutOfSight(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll('.quiz-remoto header button, .quiz-remoto footer button')]
      .filter((button) => {
        const box = button.getBoundingClientRect();
        return box.bottom > window.innerHeight + 0.5 || box.top < -0.5;
      })
      .map((button) => (button.textContent ?? '').trim()),
  );
}

test('[quiz] remote and audience fit every size, without the font @webkit', async ({
  browser,
  request,
}) => {
  test.setTimeout(120_000);
  const room = await openQuizRoom(request, { rounds: [LONG, ROUNDS[1]!] });
  const remoto = await Remoto.open(browser, { viewport: { width: 320, height: 568 } });
  const plateia = await Plateia.open(browser, { viewport: { width: 360, height: 740 } });
  for (const screen of [remoto, plateia]) {
    await screen.page.route('**/*.woff2', (route) => route.abort());
  }
  await remoto.scan(room);
  await plateia.enter(room);
  const controls = panel(remoto);

  const check = async (state: string) => {
    for (const viewport of [
      { width: 320, height: 568 },
      { width: 390, height: 844 },
      { width: 568, height: 320 },
      { width: 844, height: 390 },
    ]) {
      await remoto.page.setViewportSize(viewport);
      const at = `${state} at ${viewport.width}x${viewport.height}`;
      await expectNoSidewaysScroll(remoto.page);
      // The big words are measured again a frame after the window changes.
      await expect.soft.poll(() => spills(remoto.page), { message: at }).toEqual([]);
      expect.soft(await footerOutOfSight(remoto.page), at).toEqual([]);
      await picture(remoto.page, `remoto-${state}-${viewport.width}x${viewport.height}`);
    }
    await remoto.page.setViewportSize({ width: 320, height: 568 });
    for (const width of [360, 390, 768, 1280, 1920]) {
      await plateia.page.setViewportSize({ width, height: width < 768 ? 740 : 900 });
      await expectNoSidewaysScroll(plateia.page);
      const at = `${state} phone at ${width}`;
      await expect.soft.poll(() => spills(plateia.page, true), { message: at }).toEqual([]);
    }
    await plateia.page.setViewportSize({ width: 360, height: 740 });
  };

  await check('slides');
  await controls.open();
  await check('antes');
  await controls.tap('Iniciar quiz');
  await expect(title(plateia.page, 'Escolha um apelido')).toBeVisible();
  await check('lobby');
  await join(plateia, 'Ana Teste');
  await controls.tap('Começar as perguntas');
  await expect(title(plateia.page, LONG.question)).toBeVisible();
  await check('pergunta');
  await remoto.tap(controls.button('Revelar resposta'));
  await expect(remoto.page.getByRole('dialog')).toBeVisible();
  await check('confirmar');
  await remoto.page.getByRole('button', { name: 'Sim, revelar' }).click();
  await expect(title(plateia.page, 'Sem resposta')).toBeVisible();
  await check('revelacao');
  await controls.tap('Abrir a próxima pergunta');
  await expect(title(plateia.page, ROUNDS[1]!.question)).toBeVisible();
  await option(plateia, 'A', 'Doze').tap();
  await expect(plateia.page.getByText(/Resposta registrada/)).toBeVisible();
  await controls.reveal();
  await controls.tap('Ver o pódio');
  await expect(title(plateia.page, 'Pódio')).toBeVisible();
  await check('podio');
  await close(remoto, plateia);
});
