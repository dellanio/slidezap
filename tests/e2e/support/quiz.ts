/*
 * A live room with a quiz, and the few moves the quiz tests make on the three kinds of screen.
 * The room is opened the way the product opens one: the quiz is saved with the presentation
 * before the room goes on air.
 */
import { expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { apiJson, newOwner } from './account.ts';
import type { Plateia, Remoto, Screen } from './pages.ts';
import { prepareDeck, SLIDE_TITLES, type DeckOptions, type TestRoom } from './room.ts';

export interface TestRound {
  id: string;
  question: string;
  options: string[];
  correct: number;
  seconds: number;
  basePoints: number;
}

/** Long times, so that no question closes while a test is still looking at it. */
export const ROUNDS: readonly TestRound[] = [
  {
    id: 'r1',
    question: 'Qual árvore dá mais sombra nesta praça fictícia?',
    options: ['Ipê amarelo', 'Sibipiruna', 'Palmeira real'],
    correct: 1,
    seconds: 90,
    basePoints: 100,
  },
  {
    id: 'r2',
    question: 'Quantas quadras tem o bairro inventado do mapa?',
    options: ['Doze', 'Quarenta'],
    correct: 0,
    seconds: 90,
    basePoints: 200,
  },
  {
    id: 'r3',
    question: 'O que esfria mais uma rua ao meio-dia?',
    options: ['Asfalto novo', 'Muro pintado', 'Árvore grande', 'Placa de metal'],
    correct: 2,
    seconds: 90,
    basePoints: 100,
  },
];

export interface QuizRoomOptions extends DeckOptions {
  rounds?: readonly TestRound[];
  podium?: 1 | 3 | 5;
}

export async function openQuizRoom(
  request: APIRequestContext,
  { rounds = ROUNDS, podium = 3, ...options }: QuizRoomOptions = {},
): Promise<TestRoom> {
  const owner = await newOwner(request);
  const deck = await prepareDeck(request, owner, {
    slideTitles: SLIDE_TITLES.slice(0, 3),
    ...options,
  });
  const path = `/api/decks/${deck.id}/quiz`;
  const { rev } = await apiJson<{ rev: number }>(request, owner, 'GET', path);
  await apiJson(request, owner, 'PUT', path, { data: { rev, enabled: true, podium, rounds } });

  const { id, code, audienceUrl } = await apiJson<{
    id: string;
    code: string;
    audienceUrl: string;
  }>(request, owner, 'POST', '/api/rooms', { data: { deckId: deck.id } });
  const pair = <T>(kind: 'screen' | 'remote') =>
    apiJson<T>(request, owner, 'POST', `/api/rooms/${id}/pair`, { data: { kind } });
  const [{ pin }, { url }] = await Promise.all([
    pair<{ pin: string }>('screen'),
    pair<{ url: string }>('remote'),
  ]);
  return {
    id,
    owner,
    code,
    audienceUrl,
    screenPin: pin,
    remoteUrl: url,
    title: deck.title,
    total: deck.total,
    links: deck.links,
    titleOf: deck.titleOf,
  };
}

export type Frame = { type: string } & Record<string, unknown>;

/** Every text frame a page receives from the room, from before it opens its socket. */
export function received(screen: Screen): Frame[] {
  const seen: Frame[] = [];
  screen.page.on('websocket', (socket) => {
    socket.on('framereceived', ({ payload }) => {
      if (typeof payload === 'string') seen.push(JSON.parse(payload) as Frame);
    });
  });
  return seen;
}

/** The text of every script a page asked for. */
export function scripts(screen: Screen): Promise<string>[] {
  const seen: Promise<string>[] = [];
  screen.page.on('response', (response) => {
    if (new URL(response.url()).pathname.endsWith('.js')) {
      seen.push(response.text().catch(() => ''));
    }
  });
  return seen;
}

/** Marks that only the screens of the quiz carry. */
export const QUIZ_MARKS = /quiz-telao|quiz-remoto|quiz-celular|quiz-barra/;

/** The panel of the quiz on the remote and its main button. */
export function panel(remoto: Remoto) {
  const page = remoto.page;
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true });
  return {
    /** The way in, among the controls of the slides. */
    bar: page.getByRole('button', { name: /^Quiz/ }),
    button,
    async open(): Promise<void> {
      await this.bar.click();
      await expect(page.getByRole('heading', { name: 'Quiz', exact: true })).toBeVisible();
    },
    /** Taps a control, never closer to the last tap than a double tap. */
    async tap(name: string): Promise<void> {
      await remoto.tap(button(name));
    },
    /** Reveals with the clock still running, through the confirmation. */
    async reveal(): Promise<void> {
      await remoto.tap(button('Revelar resposta'));
      await page.getByRole('button', { name: 'Sim, revelar' }).click();
    },
    async leave(): Promise<void> {
      await remoto.tap(button('Sair do quiz'));
      await page.getByRole('button', { name: 'Sim, sair do quiz' }).click();
    },
  };
}

export const title = (page: Page, name: string): Locator =>
  page.getByRole('heading', { name, exact: true });

/** An option on a phone, by its letter and words. */
export const option = (plateia: Plateia, letter: string, text: string): Locator =>
  plateia.page
    .getByRole('group', { name: 'Alternativas' })
    .getByRole('button', { name: new RegExp(`^${letter}\\s*${text}`) });

export async function join(plateia: Plateia, nick: string): Promise<void> {
  await plateia.page.getByLabel('Apelido').fill(nick);
  await plateia.page.getByRole('button', { name: 'Entrar no quiz' }).click();
  await expect(plateia.page.getByText(`Você entrou como ${nick}`)).toBeVisible();
}

/** Nothing of the page is wider than it, so nothing scrolls sideways. */
export async function expectNoSidewaysScroll(page: Page): Promise<void> {
  const excess = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(excess).toBeLessThanOrEqual(0);
}

/**
 * The boxes of the quiz on the wall hold what is inside them: no text is cut, and nothing falls
 * off the area of the slide.
 */
export async function expectNothingCut(page: Page): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(() => {
        const area = document.querySelector('.quiz-telao');
        if (!area) return ['no quiz on the wall'];
        const bounds = area.getBoundingClientRect();
        const problems: string[] = [];
        for (const element of area.querySelectorAll<HTMLElement>('*')) {
          if (element.closest('.visualmente-oculto, svg, .parte, .trilho')) continue;
          const text = element.textContent?.trim().slice(0, 30);
          const box = element.getBoundingClientRect();
          if (box.right > bounds.right + 1 || box.bottom > bounds.bottom + 1) {
            problems.push(`outside: ${element.className} ${text}`);
          }
          if (element.matches('.caixa, .enunciado, .endereco')) {
            const child = element.firstElementChild as HTMLElement | null;
            if (!child) continue;
            const inner = child.getBoundingClientRect();
            if (inner.height > box.height + 2 || child.scrollWidth > element.clientWidth + 1) {
              problems.push(
                `cut: ${element.className} ${text} ${inner.height} in ${box.height} at ${child.style.fontSize}`,
              );
            }
          }
        }
        return problems;
      }),
    )
    .toEqual([]);
}
