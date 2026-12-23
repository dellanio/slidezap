/*
 * The three screens of a talk, driven by roles and visible words. Each one lives in its own
 * browser context, like the three devices of a real room.
 */
import {
  expect,
  type Browser,
  type BrowserContext,
  type BrowserContextOptions,
  type Locator,
  type Page,
  type WebSocketRoute,
} from '@playwright/test';
import type { TestRoom } from './room.ts';

/** A second tap on the same control of the remote counts only after this long. */
const DOUBLE_TAP_MS = 150;
const QR_NAME = 'QR para acompanhar a palestra';

interface Sighting {
  n: number;
  at: number;
}

declare global {
  interface Window {
    __talk: {
      /** When a slide entered the page, and when its image finished loading. */
      shown: Sighting[];
      loaded: Sighting[];
      clicks: number[];
      lastClick: number;
    };
  }
}

/** Runs in the page before anything else: the clock of all three is the clock of the machine. */
function record(): void {
  const talk = { shown: [], loaded: [], clicks: [], lastClick: -1000 } as Window['__talk'];
  window.__talk = talk;
  const numberOf = (element: Element) =>
    Number(/^Slide (\d+):/.exec(element.getAttribute('alt') ?? '')?.[1] ?? 0);
  let current = 0;
  new MutationObserver(() => {
    const image = document.querySelector('img[alt^="Slide "]');
    const n = image ? numberOf(image) : 0;
    if (n !== 0 && n !== current) talk.shown.push({ n, at: Date.now() });
    current = n;
  }).observe(document, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['alt', 'src'],
  });
  document.addEventListener(
    'load',
    (event) => {
      const element = event.target;
      if (!(element instanceof HTMLImageElement) || numberOf(element) === 0) return;
      talk.loaded.push({ n: numberOf(element), at: Date.now() });
    },
    true,
  );
  window.addEventListener(
    'click',
    () => {
      talk.clicks.push(Date.now());
      talk.lastClick = performance.now();
    },
    true,
  );
}

export class Screen {
  /** Uncaught errors of the page. */
  readonly errors: string[] = [];

  protected constructor(
    readonly context: BrowserContext,
    readonly page: Page,
  ) {
    page.on('pageerror', (error) => this.errors.push(error.message));
  }

  protected static async create(
    browser: Browser,
    options: BrowserContextOptions,
  ): Promise<[BrowserContext, Page]> {
    const context = await browser.newContext(options);
    await context.addInitScript(record);
    return [context, await context.newPage()];
  }

  async close(): Promise<void> {
    await this.context.close();
  }

  /** Waits for slide `n` to appear after `since`, and returns both moments. */
  async sighting(n: number, since: number): Promise<{ shown: number; loaded: number }> {
    const handle = await this.page.waitForFunction(
      ({ n, since }) => {
        const first = (list: { n: number; at: number }[]) =>
          list.find((each) => each.n === n && each.at >= since)?.at;
        const shown = first(window.__talk.shown);
        const loaded = first(window.__talk.loaded);
        return shown && loaded ? { shown, loaded } : null;
      },
      { n, since },
      { polling: 25, timeout: 20_000 },
    );
    return (await handle.jsonValue()) as { shown: number; loaded: number };
  }

  qr(): Locator {
    return this.page.getByRole('img', { name: QR_NAME });
  }

  /** The image of a slide, once it is really on the glass. */
  async expectSlideImage(n: number, title: string): Promise<void> {
    const image = this.page.getByRole('img', { name: `Slide ${n}: ${title}`, exact: true }).first();
    await expect(image).toBeVisible();
    await expect
      .poll(() => image.evaluate((node) => (node as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0);
  }
}

export class Telao extends Screen {
  static async open(browser: Browser, options: BrowserContextOptions = {}): Promise<Telao> {
    const [context, page] = await Screen.create(browser, {
      viewport: { width: 1280, height: 720 },
      ...options,
    });
    return new Telao(context, page);
  }

  /** Types the code and the PIN, as whoever stands at the venue computer does. */
  async pair(room: TestRoom): Promise<void> {
    await this.page.goto('/screen');
    await this.page.getByLabel('Código da sala').fill(room.code);
    await this.page.getByLabel('PIN do telão').fill(room.screenPin);
    await this.page.getByRole('button', { name: 'Abrir telão' }).click();
    await this.expectSlide(1, room);
    await this.expectSlideImage(1, room.titleOf(1));
  }

  /** What the live region says: it follows the wall with or without the image. */
  position(n: number, room: TestRoom): Locator {
    return this.page.getByText(
      new RegExp(`^(Tela preta\\. )?Slide ${n} de ${room.total}: ${room.titleOf(n)}`),
    );
  }

  async expectSlide(n: number, room: TestRoom): Promise<void> {
    await expect(this.position(n, room)).toBeAttached();
  }

  score(side: 'Concordo' | 'Discordo'): Locator {
    return this.page
      .getByRole('group', { name: 'Resultado da votação' })
      .getByRole('paragraph')
      .filter({ hasText: side });
  }

  async expectScore(up: number, down: number): Promise<void> {
    await expect(this.score('Concordo')).toHaveText(new RegExp(`^\\s*Concordo\\s*${up}\\s*$`));
    await expect(this.score('Discordo')).toHaveText(new RegExp(`^\\s*Discordo\\s*${down}\\s*$`));
  }

  /** Red, green, blue and alpha of the pointer layer, at a fraction of the picture. */
  canvasPixel(x: number, y: number): Promise<number[]> {
    return this.page.locator('canvas.ponteiro').evaluate(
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

  /**
   * Counts the reactions that start climbing from now on, by kind: each one leaves the page
   * again when it reaches the top, so looking at any one moment would miss some.
   */
  async watchReactions(): Promise<() => Promise<Record<string, number>>> {
    const seen = await this.page.evaluateHandle(() => {
      const counts: Record<string, number> = {};
      const known = new Set<Element>();
      new MutationObserver((changes) => {
        for (const change of changes) {
          // The first ones arrive inside the lane, which is only added along with them.
          const added = [...change.addedNodes].flatMap((node) =>
            node instanceof Element ? [node, ...node.querySelectorAll('.reacao')] : [],
          );
          for (const node of added) {
            if (!node.classList.contains('reacao') || known.has(node)) continue;
            known.add(node);
            const kind = [...node.classList].find((each) =>
              ['clap', 'heart', 'idea', 'laugh', 'wow', 'fire'].includes(each),
            );
            if (kind) counts[kind] = (counts[kind] ?? 0) + 1;
          }
        }
      }).observe(document, { subtree: true, childList: true });
      return counts;
    });
    return () => seen.jsonValue();
  }

  /** The brightest channel of anything on the wall: 0 is a wall with nothing glowing. */
  async brightest(): Promise<number> {
    const png = (await this.page.screenshot()).toString('base64');
    return this.page.evaluate(async (base64) => {
      const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('no 2d context');
      ctx.drawImage(bitmap, 0, 0);
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      let max = 0;
      for (let i = 0; i < data.length; i += 4) {
        max = Math.max(max, data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0);
      }
      return max;
    }, png);
  }

  async expectBlack(black: boolean): Promise<void> {
    if (black) await expect.poll(() => this.brightest()).toBe(0);
    else await expect.poll(() => this.brightest()).toBeGreaterThan(100);
  }

  /** Width of the largest QR for the audience on the wall. */
  async largestQr(): Promise<number> {
    const widths = await this.qr().evaluateAll((nodes) =>
      nodes.map((node) => node.getBoundingClientRect().width),
    );
    return Math.max(0, ...widths);
  }
}

export class Remoto extends Screen {
  static async open(browser: Browser, options: BrowserContextOptions = {}): Promise<Remoto> {
    const [context, page] = await Screen.create(browser, {
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      ...options,
    });
    return new Remoto(context, page);
  }

  /** Opens the address inside the QR: the secret comes after `#`. */
  async scan(room: TestRoom): Promise<void> {
    await this.page.goto(room.remoteUrl);
    await expect(this.forward).toBeEnabled();
    await expect(this.position(1, room)).toBeAttached();
  }

  get forward(): Locator {
    return this.page.getByRole('button', { name: 'Avançar', exact: true });
  }

  get back(): Locator {
    return this.page.getByRole('button', { name: 'Voltar', exact: true });
  }

  get blackout(): Locator {
    return this.page.getByRole('button', { name: /^Tela preta/ });
  }

  get poll(): Locator {
    return this.page.getByRole('button', { name: /^Votação/ });
  }

  get expandQr(): Locator {
    return this.page.getByRole('button', { name: /^Ampliar QR/ });
  }

  position(n: number, room: TestRoom): Locator {
    // The phone builds the sentence from two pieces, with a line break between them.
    return this.page.getByText(
      new RegExp(`^\\s*Slide ${n}\\s+de ${room.total}: ${room.titleOf(n)}`),
    );
  }

  async expectSlide(n: number, room: TestRoom): Promise<void> {
    await expect(this.position(n, room)).toBeAttached();
  }

  private async pastDoubleTap(): Promise<void> {
    await this.page.waitForFunction(
      (gap) => performance.now() - window.__talk.lastClick > gap,
      DOUBLE_TAP_MS,
    );
  }

  /** Taps a control and returns the moment the phone saw the tap. */
  async tap(control: Locator): Promise<number> {
    await this.pastDoubleTap();
    const before = await this.page.evaluate(() => window.__talk.clicks.length);
    await control.click();
    return this.page.evaluate((index) => window.__talk.clicks[index] ?? 0, before);
  }

  async next(): Promise<number> {
    return this.tap(this.forward);
  }

  async previous(): Promise<number> {
    return this.tap(this.back);
  }

  async openOptions(): Promise<void> {
    await this.page.getByRole('button', { name: 'Opções' }).click();
    await expect(this.page.getByRole('dialog', { name: 'Opções da sala' })).toBeVisible();
  }

  /** Ends the room, through the confirmation. */
  async end(): Promise<void> {
    await this.openOptions();
    await this.page.getByRole('button', { name: 'Encerrar sala' }).click();
    await this.page.getByRole('button', { name: 'Sim, encerrar agora' }).click();
    await expect(this.page.getByRole('heading', { name: 'Sala encerrada' })).toBeVisible();
  }
}

export class Plateia extends Screen {
  static async open(browser: Browser, options: BrowserContextOptions = {}): Promise<Plateia> {
    const [context, page] = await Screen.create(browser, {
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      ...options,
    });
    return new Plateia(context, page);
  }

  async enter(room: TestRoom): Promise<void> {
    await this.page.goto(`/j/${room.code}`);
    await this.expectSlide(1, room);
  }

  heading(n: number, room: TestRoom): Locator {
    return this.page.getByRole('heading', {
      level: 1,
      name: `Slide ${n} ${room.titleOf(n)}`,
      exact: true,
    });
  }

  async expectSlide(n: number, room: TestRoom, timeout?: number): Promise<void> {
    await expect(this.heading(n, room)).toBeVisible(timeout ? { timeout } : undefined);
  }

  async expectBlack(black: boolean): Promise<void> {
    await expect(this.page.getByText('O apresentador apagou a tela.')).toHaveCount(black ? 1 : 0);
    if (black) await expect(this.page.locator('main img')).toHaveCount(0);
  }

  async react(label: 'Palmas' | 'Amei' | 'Boa ideia'): Promise<void> {
    await this.page.getByRole('button', { name: label, exact: true }).click();
  }

  option(side: 'Concordo' | 'Discordo'): Locator {
    return this.page.getByRole('button', { name: new RegExp(`^${side}`) });
  }

  async expectScore(up: number, down: number): Promise<void> {
    await expect(this.option('Concordo')).toHaveText(new RegExp(`Concordo\\s*${up}\\s*$`));
    await expect(this.option('Discordo')).toHaveText(new RegExp(`Discordo\\s*${down}\\s*$`));
  }

  get linksTitle(): Locator {
    return this.page.getByRole('heading', { level: 1, name: 'Links da palestra' });
  }

  async expectLinksPage(room: TestRoom, maxSlide: number): Promise<void> {
    await expect(this.linksTitle).toBeVisible();
    for (const link of room.links) {
      const anchor = this.page.getByRole('link', { name: new RegExp(link.label) });
      if (link.slide <= maxSlide) await expect(anchor).toHaveAttribute('href', link.url);
      else await expect(anchor).toHaveCount(0);
    }
  }
}

export interface CuttableNetwork {
  cut(): Promise<void>;
  restore(): Promise<void>;
  /** WebSocket handshakes asked for while the network was down. */
  refused(): number;
}

/**
 * A network the test can pull out. Offline mode alone does not close a WebSocket that is already
 * open in Chromium, so the socket goes through a proxy: cutting closes the side of the server,
 * which is what the room sees, and leaves the side of the page silent, which is what a phone that
 * lost its Wi-Fi sees. Offline mode then fails every request and fires the `offline` event.
 * Call before the page opens its socket.
 */
export async function cuttableNetwork(screen: Screen): Promise<CuttableNetwork> {
  let down = false;
  let refused = 0;
  const links = new Set<{ server: WebSocketRoute; dead: boolean }>();

  await screen.page.routeWebSocket(/\/ws\//, (socket) => {
    if (down) {
      refused += 1;
      void socket.close();
      return;
    }
    const server = socket.connectToServer();
    const link = { server, dead: false };
    links.add(link);
    socket.onMessage((message) => {
      if (!link.dead) server.send(message);
    });
    server.onMessage((message) => {
      if (!link.dead) socket.send(message);
    });
    server.onClose((code, reason) => {
      if (link.dead) return;
      // 1005 and 1006 only report what happened and cannot be sent.
      const sendable = code !== undefined && (code === 1000 || code >= 3000);
      void socket.close(sendable ? { code, reason } : {});
    });
    socket.onClose(() => {
      links.delete(link);
      void server.close();
    });
  });

  return {
    async cut() {
      down = true;
      for (const link of links) {
        link.dead = true;
        await link.server.close();
      }
      links.clear();
      await screen.context.setOffline(true);
    },
    async restore() {
      down = false;
      await screen.context.setOffline(false);
    },
    refused: () => refused,
  };
}

/** What a proxy that blocks WebSockets does: every handshake ends before the socket opens. */
export async function blockWebSockets(screen: Screen): Promise<() => number> {
  let attempts = 0;
  await screen.page.routeWebSocket(/\/ws\//, (socket) => {
    attempts += 1;
    void socket.close();
  });
  return () => attempts;
}
