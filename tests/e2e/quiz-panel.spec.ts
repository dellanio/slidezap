/*
 * The quiz in the panel: registering it on the screen, keeping it through a conflict and reading
 * what was played in the report. The room is played straight through its sockets: the screens of
 * a running quiz are not what is tested here.
 */
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import WebSocket from 'ws';
import type { QuizDeck, QuizRound } from '../../packages/protocol/src/quiz.ts';
import { apiJson, newOwner, type Owner } from './support/account.ts';
import { closeImageBrowser } from './support/images.ts';
import { focusRing, layoutProblems, Painel, tabTo } from './support/panel.ts';
import { prepareDeck, SLIDE_TITLES } from './support/room.ts';

const WIDTHS = [360, 390, 768, 1280, 1920];

test.afterAll(closeImageBrowser);

interface Stored {
  quiz: QuizDeck;
  rev: number;
}

const readQuiz = (request: APIRequestContext, owner: Owner, deckId: string) =>
  apiJson<Stored>(request, owner, 'GET', `/api/decks/${deckId}/quiz`);

async function writeQuiz(
  request: APIRequestContext,
  owner: Owner,
  deckId: string,
  quiz: QuizDeck,
): Promise<void> {
  const { rev } = await readQuiz(request, owner, deckId);
  await apiJson(request, owner, 'PUT', `/api/decks/${deckId}/quiz`, { data: { rev, ...quiz } });
}

const newDeck = (request: APIRequestContext, owner: Owner) =>
  prepareDeck(request, owner, { slideTitles: SLIDE_TITLES.slice(0, 3), notes: {} });

async function openTab(page: Page, deckId: string, tab = 'Quiz'): Promise<void> {
  await page.goto(`/app/d/${deckId}`);
  await page.getByRole('tab', { name: tab }).click();
}

/** The item of the list that holds question `n`, open or not. */
const question = (page: Page, n: number) =>
  page.getByRole('listitem').filter({
    has: page.getByRole('button', { name: new RegExp(`^(Editar|Fechar) a pergunta ${n}$`) }),
  });

/** The question as written on the closed rows, in order. */
const written = (page: Page) =>
  page
    .getByRole('heading', { level: 3 })
    .evaluateAll((headings) =>
      headings.map((heading) => (heading.textContent ?? '').replace(/^\s*\d+\.\s*/, '').trim()),
    );

async function addQuestion(
  page: Page,
  n: number,
  text: string,
  options: readonly string[],
  right: number,
): Promise<void> {
  await page.getByRole('button', { name: 'Adicionar pergunta' }).click();
  const item = question(page, n);
  const field = item.getByLabel('Pergunta', { exact: true });
  await expect(field, 'a new question takes the focus').toBeFocused();
  await field.fill(text);
  for (const [i, option] of options.entries()) {
    if (i >= 2) await item.getByRole('button', { name: 'Adicionar alternativa' }).click();
    await item.getByLabel(`Alternativa ${i + 1}`, { exact: true }).fill(option);
  }
  await item.getByRole('radio', { name: `Certa: alternativa ${right}` }).check();
}

async function seriousViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
}

/** `[S4]` at every width, `[S6]` at a phone and a computer, and a picture of each of those. */
async function expectSound(page: Page, state: string): Promise<void> {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    expect(await layoutProblems(page), `[S4] ${state} ${width}`).toEqual([]);
    if (width === 390 || width === 1280) {
      expect(await seriousViolations(page), `[S6] ${state} ${width}`).toEqual([]);
      await page.screenshot({
        path: test.info().outputPath(`quizpanel-${state}-${width}.png`),
        fullPage: true,
      });
    }
  }
  await page.setViewportSize({ width: 1280, height: 800 });
}

/** Controls of the page too small for a finger. A radio or a checkbox is touched by its label. */
const smallTargets = (page: Page) =>
  page.evaluate(() => {
    const controls = document.querySelectorAll(
      '[role="tabpanel"] :is(button, textarea, input:not([type="radio"], [type="checkbox"]), label:has(input[type="radio"], input[type="checkbox"]))',
    );
    // What is not rendered, such as the buttons of a closed dialog, cannot be touched.
    return [...controls]
      .filter((control) => control.checkVisibility())
      .flatMap((control) => {
        const { width, height } = control.getBoundingClientRect();
        const name = control.getAttribute('aria-label') ?? control.textContent?.trim() ?? '';
        return height < 43.5 || width < 43.5 ? [`${name} ${width}x${height}`] : [];
      });
  });

const round = (id: string, text: string, options: string[], correct = 0): QuizRound => ({
  id,
  question: text,
  options,
  correct,
  seconds: 30,
  basePoints: 100,
});

test('[quiz] questions are registered, reloaded, edited and kept through a conflict', async ({
  browser,
  request,
}) => {
  test.setTimeout(150_000);
  const owner = await newOwner(request);
  const deck = await newDeck(request, owner);
  const painel = await Painel.open(browser);
  const { page } = painel;
  await painel.signIn(owner);
  await openTab(page, deck.id);

  const use = page.getByRole('switch', { name: 'Usar quiz nas salas' });
  const toggle = page.getByText('Usar quiz nas salas');
  const saved = page.getByText('Alterações salvas.');
  const unsaved = page.getByText('Alterações não salvas');
  const save = painel.button('Salvar');
  await expect(use).not.toBeChecked();
  await expect(page.getByText('Nenhuma pergunta ainda.')).toBeVisible();
  await expect(page.getByText('vale para salas abertas depois de salvar')).toBeVisible();
  await expect(page.getByText('só aparece quando você a revela')).toBeVisible();
  const warning = page.getByText('sem nenhuma pergunta ele não aparece na sala');
  await expect(warning).toHaveCount(0);
  await toggle.click();
  await expect(use).toBeChecked();
  await expect(warning).toBeVisible();
  await expect(unsaved).toBeVisible();

  // Half a question is refused beside each field, and nothing typed is lost.
  await painel.button('Adicionar pergunta').click();
  const first = question(page, 1);
  await first.getByLabel('Alternativa 1', { exact: true }).fill('Ipê');
  await first.getByLabel('Alternativa 2', { exact: true }).fill(' Ipê ');
  await first.getByLabel('Segundos para responder').fill('4');
  // The error must be found even when the question is closed and another tab is open.
  await first.getByRole('button', { name: 'Fechar a pergunta 1' }).click();
  await page.getByRole('tab', { name: 'Links' }).click();
  const puts: string[] = [];
  page.on('request', (sent) => sent.method() === 'PUT' && puts.push(sent.url()));
  await save.click();
  await expect(page.getByRole('tab', { name: 'Quiz' })).toHaveAttribute('aria-selected', 'true');
  for (const message of [
    'Escreva a pergunta.',
    'Há outra alternativa igual a esta.',
    'Marque qual alternativa é a certa.',
    'Use um número inteiro de 5 a 120.',
  ]) {
    await expect(first.getByRole('alert').filter({ hasText: message })).toBeVisible();
  }
  await expect(first.getByLabel('Pergunta', { exact: true })).toBeFocused();
  await expect(first.getByLabel('Alternativa 2', { exact: true })).toHaveValue(' Ipê ');
  await expect(first.getByLabel('Segundos para responder')).toHaveValue('4');
  await expect(first.getByText('Falta corrigir')).toBeVisible();
  expect(puts).toEqual([]);
  await expectSound(page, 'problems');

  await first.getByLabel('Pergunta', { exact: true }).fill('Qual árvore floresce amarela?');
  await first.getByLabel('Alternativa 2', { exact: true }).fill('Oiti');
  await first.getByRole('radio', { name: 'Certa: alternativa 1' }).check();
  await first.getByLabel('Segundos para responder').fill('15');
  await expect(first.getByRole('alert')).toHaveCount(0);

  await addQuestion(page, 2, 'O que a sombra reduz?', ['O calor', 'A chuva', 'O vento'], 1);
  await addQuestion(page, 3, 'Quem rega a muda nova?', ['Ninguém', 'A vizinhança'], 2);

  // The right answer stays on its option when another goes.
  const second = question(page, 2);
  await second.getByRole('radio', { name: 'Certa: alternativa 3' }).check();
  await second.getByRole('button', { name: 'Remover a alternativa 2' }).click();
  await expect(second.getByRole('radio', { name: 'Certa: alternativa 2' })).toBeChecked();
  await expect(second.getByLabel('Alternativa 2', { exact: true })).toHaveValue('O vento');
  await second.getByRole('radio', { name: 'Certa: alternativa 1' }).check();

  // Order, by keyboard alone.
  const order = [
    'Qual árvore floresce amarela?',
    'O que a sombra reduz?',
    'Quem rega a muda nova?',
  ];
  await expect.poll(() => written(page)).toEqual(order);
  await expect(painel.button('Subir a pergunta 1')).toBeDisabled();
  await expect(painel.button('Descer a pergunta 3')).toBeDisabled();
  await tabTo(page, painel.button('Subir a pergunta 3'), 120);
  expect(await focusRing(page)).toBe(true);
  await page.keyboard.press('Enter');
  await expect(painel.button('Subir a pergunta 2')).toBeFocused();
  await page.keyboard.press('Enter');
  // At the top there is no further up: the focus stays on the question.
  await expect(painel.button('Descer a pergunta 1')).toBeFocused();
  await expect.poll(() => written(page)).toEqual(['Quem rega a muda nova?', order[0], order[1]]);
  await expect(page.getByText('Pergunta movida para a posição 1.')).toBeAttached();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await expect.poll(() => written(page)).toEqual(order);

  // A copy lands after the original; deleting asks first.
  await painel.button('Duplicar a pergunta 1').click();
  await expect(question(page, 2).getByLabel('Pergunta', { exact: true })).toBeFocused();
  await expect(question(page, 2).getByLabel('Alternativa 1', { exact: true })).toHaveValue('Ipê');
  await painel.button('Apagar a pergunta 2').click();
  const dialog = page.getByRole('dialog', { name: 'Apagar pergunta?' });
  await expect(dialog).toContainText('Qual árvore floresce amarela?');
  await dialog.getByRole('button', { name: 'Fechar' }).click();
  await expect.poll(() => written(page)).toHaveLength(4);
  await painel.button('Apagar a pergunta 2').click();
  await dialog.getByRole('button', { name: 'Apagar pergunta' }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(() => written(page)).toEqual(order);
  await expect(
    painel.button('Editar a pergunta 2').or(painel.button('Fechar a pergunta 2')),
  ).toBeFocused();

  // Another tab and back: what was typed is still there.
  await page.getByRole('tab', { name: 'Notas' }).click();
  await painel.field('Nota do slide 1').fill('Lembrar do quiz no fim.');
  await page.getByRole('tab', { name: 'Quiz' }).click();
  await expect.poll(() => written(page)).toEqual(order);
  await page.getByRole('radio', { name: '5 lugares' }).check();

  await save.click();
  await expect(saved).toBeVisible();
  await expect(unsaved).toHaveCount(0);
  const stored = await readQuiz(request, owner, deck.id);
  expect(stored.quiz).toMatchObject({ enabled: true, podium: 5 });
  expect(
    stored.quiz.rounds.map(({ question, options, correct, seconds, basePoints }) => ({
      question,
      options,
      correct,
      seconds,
      basePoints,
    })),
  ).toEqual([
    { question: order[0], options: ['Ipê', 'Oiti'], correct: 0, seconds: 15, basePoints: 100 },
    {
      question: order[1],
      options: ['O calor', 'O vento'],
      correct: 0,
      seconds: 20,
      basePoints: 100,
    },
    {
      question: order[2],
      options: ['Ninguém', 'A vizinhança'],
      correct: 1,
      seconds: 20,
      basePoints: 100,
    },
  ]);

  // One revision for the whole editor: notes after the quiz, and the quiz after the notes.
  await page.getByRole('tab', { name: 'Notas' }).click();
  await painel.field('Nota do slide 2').fill('Mostrar o mapa.');
  await save.click();
  await expect(saved).toBeVisible();
  await page.getByRole('tab', { name: 'Quiz' }).click();
  await page.getByRole('radio', { name: '3 lugares' }).check();
  await save.click();
  await expect(saved).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);

  await page.reload();
  await page.getByRole('tab', { name: 'Quiz' }).click();
  await expect(use).toBeChecked();
  await expect(page.getByRole('radio', { name: '3 lugares' })).toBeChecked();
  await expect.poll(() => written(page)).toEqual(order);
  await expect(page.getByText('2 alternativas, 15 s, 100 pontos')).toBeVisible();
  await painel.button('Editar a pergunta 2').click();
  await expect(second.getByRole('radio', { name: 'Certa: alternativa 1' })).toBeChecked();
  await second.getByLabel('Pergunta', { exact: true }).fill('O que a sombra diminui?');
  await second.getByLabel('Pontos por acerto').fill('500');

  // Meanwhile, somewhere else.
  const before = await readQuiz(request, owner, deck.id);
  await writeQuiz(request, owner, deck.id, {
    ...before.quiz,
    podium: 1,
    rounds: before.quiz.rounds.map((each, i) =>
      i === 2 ? { ...each, question: 'Quem cuida da muda nova?' } : each,
    ),
  });
  await save.click();
  await expect(page.getByRole('alert')).toContainText('Esta apresentação mudou em outro lugar.');
  await expect(second.getByLabel('Pergunta', { exact: true })).toHaveValue(
    'O que a sombra diminui?',
  );
  await expect(unsaved).toBeVisible();
  await painel.button('Carregar e manter o que digitei').click();
  await expect(
    page.getByText('Versão nova carregada com as suas mudanças por cima.'),
  ).toBeVisible();
  await expect(page.getByRole('radio', { name: '1 lugar' })).toBeChecked();
  const merged = [order[0], 'O que a sombra diminui?', 'Quem cuida da muda nova?'];
  await expect.poll(() => written(page)).toEqual(merged);
  await save.click();
  await expect(saved).toBeVisible();
  const after = await readQuiz(request, owner, deck.id);
  expect(after.quiz.rounds.map((each) => each.question)).toEqual(merged);
  expect(after.quiz.rounds[1]?.basePoints).toBe(500);
  expect(after.quiz.podium).toBe(1);

  // Off keeps the questions.
  await toggle.click();
  await save.click();
  await expect(saved).toBeVisible();
  await page.reload();
  await page.getByRole('tab', { name: 'Quiz' }).click();
  await expect(use).not.toBeChecked();
  await expect.poll(() => written(page)).toEqual(merged);
  expect((await readQuiz(request, owner, deck.id)).quiz).toMatchObject({ enabled: false });

  expect(painel.errors).toEqual([]);
  await painel.close();
});

test('[quiz][S4][S6] thirty long questions hold up at every width, in both languages', async ({
  browser,
  request,
}) => {
  test.setTimeout(150_000);
  const owner = await newOwner(request);
  const deck = await newDeck(request, owner);
  const unbroken = 'Arborizaçãoparticipativa'.repeat(10);
  await writeQuiz(request, owner, deck.id, {
    enabled: true,
    podium: 3,
    rounds: Array.from({ length: 30 }, (_, i) =>
      round(`r${i}`, `${i + 1} ${unbroken}`.slice(0, 200), [
        unbroken.slice(0, 80),
        `B${unbroken}`.slice(0, 80),
        `C${unbroken}`.slice(0, 80),
        'Uma alternativa de tamanho comum, com espaços entre as palavras',
      ]),
    ),
  });

  const painel = await Painel.open(browser);
  const { page } = painel;
  await painel.signIn(owner);
  await openTab(page, deck.id);
  await expect(page.getByText('30 de 30 perguntas')).toBeVisible();
  await expect(painel.button('Adicionar pergunta')).toBeDisabled();
  await expect(painel.button('Duplicar a pergunta 1')).toBeDisabled();
  await expectSound(page, 'closed');

  await painel.button('Editar a pergunta 1').click();
  await expect(question(page, 1).getByLabel('Alternativa 4', { exact: true })).toBeVisible();
  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await smallTargets(page), `targets at ${width}`).toEqual([]);
  }
  await expectSound(page, 'open');

  await painel.button('Apagar a pergunta 30').click();
  const dialog = page.getByRole('dialog', { name: 'Apagar pergunta?' });
  await page.setViewportSize({ width: 360, height: 800 });
  expect(await layoutProblems(page)).toEqual([]);
  expect(await seriousViolations(page)).toEqual([]);
  await dialog.getByRole('button', { name: 'Fechar' }).click();

  await page.addInitScript(() => localStorage.setItem('slidezap.locale', 'en'));
  await openTab(page, deck.id);
  await expect(page.getByRole('switch', { name: 'Use a quiz in rooms' })).toBeChecked();
  await page.getByRole('button', { name: 'Edit question 1', exact: true }).click();
  await expectSound(page, 'english');

  expect(painel.errors).toEqual([]);
  await painel.close();
});

// --------------------------------------------------------------------------- report

interface Message {
  type: string;
  [field: string]: unknown;
}

/** One device of the room, with what it was told. */
async function device(url: string, origin: string, cookie?: string) {
  const socket = new WebSocket(url, { origin, headers: cookie ? { Cookie: cookie } : {} });
  const heard: Message[] = [];
  socket.on('message', (data, binary) => {
    if (!binary) heard.push(JSON.parse(String(data)) as Message);
  });
  await new Promise<void>((resolve, reject) => {
    socket.once('open', () => resolve());
    socket.once('error', reject);
  });
  return {
    send: (message: object) => socket.send(JSON.stringify(message)),
    /** Waits for the `count`th message that fits. */
    async until(fits: (message: Message) => boolean, count = 1): Promise<void> {
      await expect.poll(() => heard.filter(fits).length).toBeGreaterThanOrEqual(count);
    },
    close: () => socket.close(),
  };
}

test('[quiz] the report and its file show the quiz that was played', async ({
  browser,
  request,
  baseURL,
}) => {
  test.setTimeout(150_000);
  const origin = baseURL ?? '';
  const owner = await newOwner(request);
  const deck = await newDeck(request, owner);
  await writeQuiz(request, owner, deck.id, {
    enabled: true,
    podium: 3,
    rounds: [
      round('r1', 'Qual árvore floresce amarela?', ['Ipê', 'Oiti'], 0),
      round('r2', 'O que a sombra reduz?', ['A chuva', 'O calor'], 1),
      round('r3', 'Alguém vai responder?', ['Sim', 'Não'], 1),
    ],
  });

  const room = await apiJson<{ id: string; code: string }>(request, owner, 'POST', '/api/rooms', {
    data: { deckId: deck.id },
  });
  const { url } = await apiJson<{ url: string }>(
    request,
    owner,
    'POST',
    `/api/rooms/${room.id}/pair`,
    { data: { kind: 'remote' } },
  );
  const paired = await request.post('/api/pair', {
    data: { code: room.code, kind: 'remote', secret: new URL(url).hash.slice(1) },
  });
  expect(paired.status()).toBe(204);
  const cookie = (paired.headers()['set-cookie'] ?? '').split(';')[0];
  const socketUrl = `${origin.replace(/^http/, 'ws')}/ws/${room.code}`;
  const remote = await device(`${socketUrl}/remote`, origin, cookie);
  await remote.until((message) => message.type === 'snapshot');

  const nicks = ['Ana', 'Bia', 'Caio'];
  const phones = await Promise.all(
    nicks.map(async () => {
      const phone = await device(`${socketUrl}/audience`, origin);
      phone.send({ type: 'hello', participantId: randomBytes(16).toString('hex') });
      await phone.until((message) => message.type === 'snapshot');
      return phone;
    }),
  );
  const status = (field: 'players' | 'answers', value: number) => (message: Message) =>
    message.type === 'quizStatus' && message[field] === value;
  const revealed = (id: string) => (message: Message) =>
    message.type === 'quizReveal' && message['id'] === id;
  const asked = (id: string) => (message: Message) =>
    message.type === 'quizRound' && message['id'] === id;

  remote.send({ type: 'quizStart' });
  await remote.until((message) => message.type === 'quizStatus' && message['phase'] === 'lobby');
  for (const [i, phone] of phones.entries()) phone.send({ type: 'quizJoin', nick: nicks[i] });
  await remote.until(status('players', 3));

  // Ana is right twice, Bia once, Caio never; nobody answers the third.
  for (const [id, choices] of [
    ['r1', [0, 0, 1]],
    ['r2', [1, 0, 0]],
    ['r3', []],
  ] as const) {
    remote.send({ type: 'quizNext' });
    await Promise.all(phones.map((phone) => phone.until(asked(id))));
    for (const [i, choice] of choices.entries()) {
      phones[i]?.send({ type: 'quizAnswer', round: id, choice });
    }
    // Of this question: the reveal of the one before also says how many answered.
    const allIn = (message: Message) =>
      status('answers', 3)(message) &&
      message['phase'] === 'question' &&
      message['round'] === (id === 'r1' ? 1 : 2);
    if (choices.length) await remote.until(allIn);
    remote.send({ type: 'quizReveal' });
    await remote.until(revealed(id));
  }
  remote.send({ type: 'quizNext' });
  await remote.until((message) => message.type === 'quizPodium');
  await apiJson(request, owner, 'POST', `/api/rooms/${room.id}/end`);
  for (const each of [remote, ...phones]) each.close();

  const painel = await Painel.open(browser, { acceptDownloads: true });
  const { page } = painel;
  await painel.signIn(owner);
  await page.goto(`/app/r/${room.id}`);
  const quiz = page.getByRole('region', { name: 'Quiz' });
  await expect(quiz).toContainText('3 participantes');
  // Whoever never scored is not on the podium.
  const podium = quiz.getByRole('list').first().getByRole('listitem');
  await expect(podium).toHaveText([/^\s*1º\s*Ana\s*\d+ pontos/, /^\s*2º\s*Bia\s*\d+ pontos/]);
  await expect(quiz).not.toContainText('Caio');
  const asQuestion = (name: string) =>
    quiz
      .getByRole('listitem')
      .filter({ has: page.getByRole('heading', { level: 3, name, exact: true }) });
  const one = asQuestion('1. Qual árvore floresce amarela?').getByRole('listitem');
  await expect(one).toHaveText([/Ipê\s*Certa\s*2 respostas/, /Oiti\s*1 resposta/]);
  const two = asQuestion('2. O que a sombra reduz?');
  await expect(two.getByRole('listitem')).toHaveText([
    /A chuva\s*2 respostas/,
    /O calor\s*Certa\s*1 resposta/,
  ]);
  await expect(two).toContainText(/Tempo mediano de resposta: [\d,]+\ss/);
  await expect(asQuestion('3. Alguém vai responder?')).toContainText('Ninguém respondeu.');
  await expect(page.getByText('e os apelidos do pódio do quiz')).toBeVisible();

  const downloading = page.waitForEvent('download');
  await painel.button('Exportar JSON').click();
  const text = await readFile(await (await downloading).path(), 'utf8');
  const file = JSON.parse(text) as {
    quiz: {
      players: number;
      podium: { nick: string }[];
      rounds: { correct: number; counts: number[] }[];
    };
  };
  expect(file.quiz.players).toBe(3);
  expect(file.quiz.podium.map((each) => each.nick)).toEqual(['Ana', 'Bia']);
  expect(file.quiz.rounds.map((each) => [each.correct, ...each.counts])).toEqual([
    [0, 2, 1],
    [1, 2, 1],
    [1, 0, 0],
  ]);
  for (const hidden of [room.id, owner.uid, owner.email, '"pid"', '"uid"']) {
    expect(text).not.toContain(hidden);
  }
  await expectSound(page, 'report');

  expect(painel.errors).toEqual([]);
  await painel.close();
});

/** A report made up for the screen alone, answered in place of the server's. */
function answer(quiz?: object) {
  const startedAt = Date.UTC(2026, 11, 21, 15);
  const summary = {
    uniqueDevices: 300,
    peak: 300,
    openedLinkPct: 0,
    reactionsTotal: 0,
    reactionsByKind: {},
    polls: [],
    topLinks: [],
    durationMin: 10,
  };
  return {
    room: {
      id: 'demo',
      code: 'ABCD',
      deckId: 'deck',
      deckTitle: 'Palestra de exemplo',
      status: 'ended',
      createdAt: startedAt,
      endedAt: startedAt + 600_000,
      linksUntil: startedAt,
      summary,
    },
    summary,
    full: {
      startedAt,
      stepSeconds: 10,
      slides: [{ n: 1, enteredAt: startedAt, seconds: 600, reactions: 0, clicks: 0 }],
      timeline: [{ t: 0, reactions: 0, connected: 300 }],
      links: [],
      ...(quiz && { quiz }),
    },
  };
}

test('[quiz][S4][S6] the report holds up with ties, long words and thirty questions', async ({
  browser,
  request,
}) => {
  test.setTimeout(150_000);
  const painel = await Painel.open(browser);
  const { page } = painel;
  await painel.signIn(await newOwner(request));
  let body = answer();
  await page.route('**/api/rooms/demo/report', (route) => route.fulfill({ json: body }));
  const show = async (next: ReturnType<typeof answer>) => {
    body = next;
    await page.goto('/app/r/demo');
    await expect(page.getByRole('heading', { name: 'Relatório completo' })).toBeVisible();
  };

  await show(answer());
  await expect(page.getByRole('heading', { name: 'Quiz' })).toHaveCount(0);
  await expect(page.getByText('sem dados de pessoas')).toBeVisible();

  await show(answer({ players: 1, podium: [], rounds: [] }));
  const quiz = page.getByRole('region', { name: 'Quiz' });
  await expect(quiz).toContainText('1 participante');
  await expect(quiz).toContainText('Ninguém pontuou.');
  await expect(quiz).toContainText('Nenhuma pergunta chegou a ser feita.');

  const unbroken = 'Arborizaçãoparticipativa'.repeat(10);
  const markup = '<img src=x onerror=alert(1)>';
  await show(
    answer({
      players: 300,
      podium: [
        { place: 1, nick: 'W'.repeat(16), score: 3000 },
        { place: 1, nick: markup, score: 3000 },
        { place: 3, nick: 'שלום עולם', score: 1 },
      ],
      rounds: Array.from({ length: 30 }, () => ({
        question: unbroken.slice(0, 200),
        options: [unbroken.slice(0, 80), `B${unbroken}`.slice(0, 80), 'C', 'D'],
        correct: 1,
        counts: [300, 0, 0, 0],
        medianSeconds: 119.9,
      })),
    }),
  );
  const podium = quiz.getByRole('list').first().getByRole('listitem');
  await expect(podium).toHaveText([/1º\s*W{16}\s*empate/, /empate/, /3º/]);
  await expect(podium.nth(2)).not.toContainText('empate');
  // A nickname is text, whatever it looks like.
  await expect(podium.nth(1)).toContainText(markup);
  await expect(quiz.locator('img')).toHaveCount(0);
  await expectSound(page, 'report-long');

  await page.addInitScript(() => localStorage.setItem('slidezap.locale', 'en'));
  await page.reload();
  await expect(page.getByRole('region', { name: 'Quiz' })).toContainText('300 players');
  expect(await layoutProblems(page)).toEqual([]);
  expect(painel.errors).toEqual([]);
  await painel.close();
});
