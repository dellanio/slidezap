/*
 * The presenter's computer: the panel driven by roles and visible words, and the checks of its
 * layout.
 */
import {
  expect,
  type Browser,
  type BrowserContext,
  type BrowserContextOptions,
  type Locator,
  type Page,
} from '@playwright/test';
import type { Owner } from './account.ts';

export interface PdfFile {
  name: string;
  mimeType: string;
  buffer: Buffer;
}

export const pdfFile = (name: string, bytes: Uint8Array): PdfFile => ({
  name,
  mimeType: 'application/pdf',
  buffer: Buffer.from(bytes),
});

export class Painel {
  /** Uncaught errors and console errors, other than the log of a refused request. */
  readonly errors: string[] = [];

  private constructor(
    readonly context: BrowserContext,
    readonly page: Page,
  ) {
    page.on('pageerror', (error) => this.errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) {
        this.errors.push(message.text());
      }
    });
  }

  static async open(browser: Browser, options: BrowserContextOptions = {}): Promise<Painel> {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      ...options,
    });
    return new Painel(context, await context.newPage());
  }

  async close(): Promise<void> {
    // A simulated answer still on its way would fail a test that is already over.
    await this.page.unrouteAll({ behavior: 'ignoreErrors' });
    await this.context.close();
  }

  heading(name: string | RegExp): Locator {
    return this.page.getByRole('heading', { level: 1, name, exact: typeof name === 'string' });
  }

  button(name: string): Locator {
    return this.page.getByRole('button', { name, exact: true });
  }

  field(label: string): Locator {
    return this.page.getByLabel(label, { exact: true });
  }

  async fillCredentials(email: string, password: string): Promise<void> {
    await this.field('E-mail').fill(email);
    await this.field('Senha').fill(password);
  }

  async signIn(owner: Owner): Promise<void> {
    await this.page.goto('/entrar');
    await this.fillCredentials(owner.email, owner.password);
    await this.button('Entrar').click();
    await expect(this.heading('Minhas apresentações')).toBeVisible();
  }

  async signUp(name: string, email: string, password: string): Promise<void> {
    await this.page.goto('/entrar?modo=criar');
    await expect(this.heading('Crie sua conta')).toBeVisible();
    await this.field('Nome').fill(name);
    await this.fillCredentials(email, password);
    await this.field('Repita a senha').fill(password);
    await this.button('Criar conta').click();
    await expect(this.heading('Confirme seu e-mail')).toBeVisible();
  }

  /** Chooses a file through the button that opens the file dialog. */
  async choose(button: Locator, file: PdfFile): Promise<void> {
    const chooser = this.page.waitForEvent('filechooser');
    await button.click();
    await (await chooser).setFiles(file);
  }

  /** What comes after a PDF is sent: how the phones show it. Leaves without choosing. */
  async decidePhoneLater(timeout = 45_000): Promise<void> {
    await expect(this.heading('Como a plateia vai ver no celular?')).toBeVisible({ timeout });
    await this.page.getByRole('link', { name: 'Decidir depois' }).click();
    await expect(this.heading('Confira os links que achamos no PDF')).toBeVisible();
  }

  /** The card of one presentation on the dashboard. */
  card(title: string): Locator {
    return this.page
      .getByRole('listitem')
      .filter({ has: this.page.getByRole('heading', { level: 2, name: title, exact: true }) });
  }

  region(name: 'Telão' | 'Seu celular - Controlar Apresentação' | 'Plateia'): Locator {
    return this.page.getByRole('region', { name, exact: true });
  }

  /** The PIN on the room screen, without the space that makes it readable. */
  async pin(): Promise<string> {
    const shown = this.region('Telão').getByText(/^\s*\d{3}\s\d{3}\s*$/);
    await expect(shown).toBeVisible();
    return ((await shown.textContent()) ?? '').replace(/\D/g, '');
  }

  /** The public address of the audience, as written on the room screen. */
  async audiencePath(): Promise<string> {
    const shown = this.region('Plateia').getByText(/\/j\//);
    await expect(shown).toBeVisible();
    return new URL(`http://${(await shown.textContent())?.trim()}`).pathname;
  }

  /**
   * The addresses of the remote that reached this page, one for each QR drawn. Call before the
   * room screen opens.
   */
  remoteAddresses(): string[] {
    const addresses: string[] = [];
    this.page.on('response', (response) => {
      if (!response.url().endsWith('/pair') || response.request().method() !== 'POST') return;
      void response.json().then(
        (body: { url?: string }) => body.url && addresses.push(body.url),
        () => {},
      );
    });
    return addresses;
  }
}

/** What sticks out of the window or is cut in half, in words. Empty means a clean layout. */
export function layoutProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found = new Set<string>();
    const width = document.documentElement.clientWidth;
    const scrolls = document.documentElement.scrollWidth;
    if (scrolls > width) found.add(`the page scrolls sideways: ${scrolls}px in ${width}px`);
    const name = (element: Element) => {
      const classes = [...element.classList].filter((each) => !each.startsWith('svelte-'));
      const text = (element.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 50);
      return `<${element.tagName.toLowerCase()} ${classes.join('.')}> "${text}"`;
    };
    const dialog = document.querySelector('dialog[open]');
    for (const element of (dialog ?? document.body).querySelectorAll('*')) {
      if (element.closest('.visualmente-oculto, [hidden]')) continue;
      // The edge of a drawing cuts what is inside it, as a crop of a photo does.
      if (element.parentElement?.closest('svg')) continue;
      const box = element.getBoundingClientRect();
      // One pixel is how text meant only for screen readers is kept off the glass.
      if (box.width <= 1 || box.height <= 1) continue;
      // What is typed scrolls inside its field, as in any form.
      if (element.matches('input, textarea, select, option')) continue;
      const style = getComputedStyle(element);
      if (style.visibility === 'hidden') continue;
      const ownText = [...element.childNodes].filter(
        (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
      );
      if (box.right > width + 1 || box.left < -1) {
        found.add(`${name(element)} leaves the window: ${Math.round(box.right)}px`);
      }
      if (
        ['hidden', 'clip'].includes(style.overflowX) &&
        element.scrollWidth > element.clientWidth + 1
      ) {
        found.add(`${name(element)} is cut: ${element.scrollWidth}px in ${element.clientWidth}px`);
      }
      // Ink past the control or the window, which a box that did not grow would hide.
      const control = element.closest('button, a, label, summary') ?? element;
      const room = control.getBoundingClientRect();
      for (const node of ownText) {
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const rect of range.getClientRects()) {
          if (rect.width === 0) continue;
          if (rect.right > width + 1) {
            found.add(`text of ${name(element)} ends at ${Math.round(rect.right)}px`);
          } else if (rect.right > room.right + 2 || rect.left < room.left - 2) {
            found.add(`text of ${name(element)} spills out of ${name(control)}`);
          }
        }
      }
    }
    return [...found];
  });
}

/** Presses Tab until `target` has the focus, as somebody without a mouse would. */
export async function tabTo(page: Page, target: Locator, limit = 60): Promise<void> {
  await expect(target).toBeVisible();
  for (let presses = 0; presses <= limit; presses += 1) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  throw new Error(`Tab never reached ${target}`);
}

/** Whether the focused element, or the drawing that stands for it, shows a ring. */
export function focusRing(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const focused = document.activeElement;
    if (!focused || focused === document.body) return false;
    return [focused, focused.nextElementSibling].some((element) => {
      if (!element) return false;
      const style = getComputedStyle(element);
      const outline = style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0;
      return outline || style.boxShadow !== 'none';
    });
  });
}
