/*
 * The public pages and the end of an account: home, privacy, terms, abuse reports, the 404 page
 * and "delete my account", on the built site with real accounts of the emulators.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { documentStatus, newOwner, PASSWORD, PROJECT, type Owner } from './support/account.ts';
import { closeImageBrowser } from './support/images.ts';
import { layoutProblems, Painel } from './support/panel.ts';
import { openTestRoom, prepareDeck, type TestRoom } from './support/room.ts';

const FIRESTORE = `http://${process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'}`;
const AUTH = `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099'}`;
const DOCUMENTS = `${FIRESTORE}/v1/projects/${PROJECT}/databases/(default)/documents`;
/** The emulators take this as the administrator. */
const ADMIN = { authorization: 'Bearer owner' };

const WIDTHS = [360, 390, 768, 1280, 1920];
const LANGUAGES = ['pt-BR', 'en'] as const;
/** Written in Portuguese only: address and title. */
const GUIDES = {
  '/apresentar-pdf': 'Como apresentar um PDF',
  '/slides-interativos': 'Slides interativos',
  '/enquete-ao-vivo': 'Enquete ao vivo',
  '/alternativa-mentimeter': 'Alternativa ao Mentimeter',
  '/blog/como-fazer-slides-para-apresentar-pelo-celular': 'Como fazer slides pelo celular',
} as const;
/** Address and title: the pages search engines find have one address per language. */
const PUBLIC_PAGES = {
  'pt-BR': {
    '/': 'Sua apresentação ao vivo',
    '/privacidade': 'Política de privacidade',
    '/termos': 'Termos de uso',
    ...GUIDES,
    '/denunciar': 'Denunciar uma sala',
    '/nao-existe': 'Página não encontrada',
  },
  en: {
    '/en': 'The audience already has a phone',
    '/en/privacy': 'Privacy policy',
    '/en/terms': 'Terms of use',
    '/denunciar': 'Report a room',
    '/nao-existe': 'Page not found',
  },
} as const;

test.afterAll(closeImageBrowser);

const heading = (page: Page, name: string | RegExp) =>
  page.getByRole('heading', { level: 1, name });

async function inLanguage(page: Page, language: (typeof LANGUAGES)[number]): Promise<void> {
  await page.addInitScript((value) => localStorage.setItem('slidezap.locale', value), language);
}

async function seriousViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
}

interface Stored {
  name: string;
  fields: Record<string, { stringValue?: string }>;
}

async function stored(request: APIRequestContext, collection: string): Promise<Stored[]> {
  const response = await request.get(`${DOCUMENTS}/${collection}?pageSize=1000`, {
    headers: ADMIN,
  });
  expect(response.status()).toBe(200);
  return ((await response.json()) as { documents?: Stored[] }).documents ?? [];
}

const reportsAbout = async (request: APIRequestContext, uid: string) =>
  (await stored(request, 'abuseReports')).filter(
    (doc) => doc.fields['ownerUid']?.stringValue === uid,
  );

async function authUserExists(request: APIRequestContext, uid: string): Promise<boolean> {
  const response = await request.post(
    `${AUTH}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:lookup`,
    { headers: ADMIN, data: { localId: [uid] } },
  );
  expect(response.status(), await response.text()).toBe(200);
  return ((await response.json()) as { users?: unknown[] }).users?.length === 1;
}

/** What an operator, or a deletion that stopped halfway, leaves on the account record. */
async function setStatus(request: APIRequestContext, uid: string, status: string): Promise<void> {
  const response = await request.patch(`${DOCUMENTS}/users/${uid}?updateMask.fieldPaths=status`, {
    headers: ADMIN,
    data: { fields: { status: { stringValue: status } } },
  });
  expect(response.status(), await response.text()).toBe(200);
}

const decksOf = async (request: APIRequestContext, uid: string) =>
  (await stored(request, 'decks')).filter((doc) => doc.fields['ownerUid']?.stringValue === uid);

/** Nothing in the database belongs to the account, and its sign-in no longer exists. */
async function expectErased(request: APIRequestContext, owner: Owner, room: TestRoom) {
  for (const collection of ['decks', 'rooms', 'abuseReports', 'pendingPurges']) {
    const left = (await stored(request, collection)).filter(
      (doc) => doc.fields['ownerUid']?.stringValue === owner.uid,
    );
    expect(left, collection).toEqual([]);
  }
  expect(
    (await stored(request, 'invites')).filter(
      (doc) => doc.fields['usedBy']?.stringValue === owner.uid,
    ),
  ).toEqual([]);
  expect(await documentStatus(request, `users/${owner.uid}`)).toBe(404);
  expect(await documentStatus(request, `rooms/${room.id}`)).toBe(404);
  expect(await authUserExists(request, owner.uid)).toBe(false);
}

test('the home page takes a code to its room and says what is wrong with others', async ({
  page,
  request,
}) => {
  const room = await openTestRoom(request);
  await page.goto('/');
  await expect(heading(page, /Sua apresentação ao vivo/)).toBeVisible();
  // At the top and at the foot of the page.
  const create = page.getByRole('link', { name: 'Criar apresentação' });
  await expect(create).toHaveCount(2);
  for (const link of await create.all()) await expect(link).toHaveAttribute('href', '/entrar');
  await expect(page.getByText('cadastro de quem apresenta é por convite')).toBeVisible();
  await expect(page.getByText(/GitHub|código aberto/i)).toHaveCount(0);

  const field = page.getByLabel('Tenho um código');
  const enter = page.getByRole('button', { name: 'Entrar na sala' });
  // A look-alike is told as it is typed; a short code only when sent.
  await field.fill('k0');
  await expect(page.getByRole('alert')).toContainText('não usa 0, O, 1, I nem L');
  await field.fill('k7');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await enter.click();
  await expect(page.getByRole('alert')).toContainText('4 caracteres');
  await expect(page).toHaveURL('/');
  // Going on typing takes the complaint back, and each character shows in a box of its own.
  await field.press('End');
  await field.press('q');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.locator('.casa')).toHaveText(['K', '7', 'Q', '']);

  await field.fill(room.code.toLowerCase());
  await enter.click();
  await expect(page).toHaveURL(`/j/${room.code}`);
  await expect(heading(page, `Slide 1 ${room.titleOf(1)}`)).toBeVisible();
});

test('the link goes from the speaker to a phone of the audience, one scene at a time', async ({
  page,
}) => {
  await page.goto('/');
  const scenes = page.getByRole('group', { name: 'O caminho do link' });
  // The phone is only fetched when the reader gets near it.
  await expect(scenes).toHaveCount(0);
  await page.getByRole('heading', { name: 'Manda no zap' }).scrollIntoViewIfNeeded();
  const picture = page.getByRole('img', { name: 'Um celular com o grupo da turma no WhatsApp' });
  // Choosing a scene stops the clock, so each one stays for as long as the test looks at it.
  for (const name of ['A pessoa toca', 'E assiste ao vivo', 'Você manda o link']) {
    const scene = scenes.getByRole('button', { name });
    await scene.click();
    await expect(scene).toHaveAttribute('aria-pressed', 'true');
    await expect(picture).toHaveAccessibleName(new RegExp(`${name}\\.$`));
    await expect(scenes.getByRole('button', { name: 'Continuar' })).toBeVisible();
  }
});

test('search engines and assistants find the public pages, and only them', async ({ request }) => {
  const home = await (await request.get('/')).text();
  expect(home.match(/<h1/g)).toHaveLength(1);
  expect(home).toMatch(/<h3[^>]*>O que é o SlideZap\?<\/h3>/);
  const data = /<script type="application\/ld\+json">(.*?)<\/script>/.exec(home)?.[1] ?? '';
  expect(JSON.parse(data)).toMatchObject({ '@context': 'https://schema.org' });

  for (const [path, type] of [
    ['/robots.txt', 'text/plain'],
    ['/llms.txt', 'text/plain'],
    ['/llms-full.txt', 'text/plain'],
    ['/.well-known/security.txt', 'text/plain'],
    ['/sitemap.xml', 'xml'],
    ['/index.md', 'text/markdown; charset=utf-8'],
    ['/privacidade.md', 'text/markdown; charset=utf-8'],
    ['/en.md', 'text/markdown; charset=utf-8'],
    ['/en/privacy.md', 'text/markdown; charset=utf-8'],
    ['/og.png', 'image/png'],
    ['/icon-512.png', 'image/png'],
  ] as const) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(200);
    expect(response.headers()['content-type'], path).toContain(type);
  }

  const sitemap = await (await request.get('/sitemap.xml')).text();
  const listed = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(([, url = '']) => url);
  expect(listed).toHaveLength(6 + Object.keys(GUIDES).length);
  const alternates = new Map<string, string[]>();
  for (const url of listed) {
    const { pathname } = new URL(url);
    const response = await request.get(pathname);
    expect(response.status(), pathname).toBe(200);
    expect(response.headers()['x-robots-tag'], pathname).toBeUndefined();
    expect(response.headers()['link'], pathname).toContain('rel="alternate"');
    const html = await response.text();
    expect(html, pathname).toContain(`<link rel="canonical" href="${url}"`);
    // In its language as it is served, before any script runs.
    const language = /^\/en(\/|$)/.test(pathname) ? 'en' : 'pt-BR';
    expect(html, pathname).toContain(`<html lang="${language}"`);
    expect(html.match(/<h1/g), pathname).toHaveLength(1);
    const links = [...html.matchAll(/hreflang="([^"]+)" href="(https?:[^"]+)"/g)];
    alternates.set(
      url,
      links.map(([, code, href]) => `${code} ${href}`),
    );
    if (pathname in GUIDES) {
      expect(links, pathname).toHaveLength(0);
      alternates.delete(url);
    } else {
      expect(html, pathname).toContain(`hreflang="${language}" href="${url}"`);
    }
  }
  // Two pages that do not name each other are not taken as translations.
  for (const [url, links] of alternates) {
    expect(links, url).toHaveLength(3);
    for (const link of links) expect(alternates.get(link.split(' ')[1] ?? ''), url).toEqual(links);
  }
  for (const path of ['/entrar', '/app', '/denunciar', '/j/ABCD', '/screen']) {
    const response = await request.get(path);
    expect(response.headers()['x-robots-tag'], path).toBe('noindex');
  }
  expect((await request.get('/nao-existe')).status()).toBe(404);
  expect((await request.get('/nao-existe.md')).status()).toBe(404);
});

test('each address keeps its language, whatever the browser asks for', async ({ browser }) => {
  for (const locale of ['pt-BR', 'en-US']) {
    const context = await browser.newContext({ locale });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    for (const [language, path, title] of [
      ['pt-BR', '/', PUBLIC_PAGES['pt-BR']['/']],
      ['en', '/en', PUBLIC_PAGES.en['/en']],
    ] as const) {
      await page.goto(path, { waitUntil: 'networkidle' });
      await expect(heading(page, new RegExp(title))).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('lang', language);
    }
    expect(errors, locale).toEqual([]);
    await context.close();
  }
});

test('the language links lead to the same page, and the choice stays for the others', async ({
  page,
}) => {
  // A click before the scripts run still leads there, but nothing remembers the choice.
  await page.goto('/privacidade', { waitUntil: 'networkidle' });
  await page.getByRole('link', { name: 'English' }).click();
  await expect(page).toHaveURL('/en/privacy');
  await expect(heading(page, 'Privacy policy')).toBeVisible();
  await expect(page.getByRole('link', { name: 'English' })).toHaveAttribute('aria-current', 'page');

  // The name of the site and the footer stay in the language being read.
  await page.getByRole('contentinfo').getByRole('link', { name: 'Terms of use' }).click();
  await expect(page).toHaveURL('/en/terms');
  await page.getByRole('banner').getByRole('link').first().click();
  await expect(page).toHaveURL('/en');

  // A page with a single address follows the choice, and changes in place.
  await page.goto('/denunciar');
  await expect(heading(page, 'Report a room')).toBeVisible();
  await page.getByRole('button', { name: 'Português' }).click();
  await expect(heading(page, 'Denunciar uma sala')).toBeVisible();
  await expect(page).toHaveURL('/denunciar');
});

test('the home page offers to create an account when sign-up is open', async ({ page }) => {
  await page.route('**/api/config', (route) =>
    route.fulfill({ json: { signupMode: 'open', roomsOpen: true, uploadsOpen: true } }),
  );
  await page.goto('/');
  const create = page.getByRole('link', { name: 'Criar apresentação' });
  await expect(create).toHaveCount(2);
  for (const link of await create.all()) {
    await expect(link).toHaveAttribute('href', '/entrar?modo=criar');
  }
  await expect(page.getByText('é por convite')).toHaveCount(0);
});

test('the guides are linked from the home page, from each other and to the sign-up', async ({
  page,
}) => {
  await page.route('**/api/config', (route) =>
    route.fulfill({ json: { signupMode: 'open', roomsOpen: true, uploadsOpen: true } }),
  );
  await page.goto('/en', { waitUntil: 'networkidle' });
  await expect(page.locator('a[href="/apresentar-pdf"]')).toHaveCount(0);
  await page.goto('/');
  const guides = page.getByRole('navigation', { name: 'Guias para a sua apresentação' });
  await expect(guides.getByRole('link')).toHaveCount(Object.keys(GUIDES).length);

  for (const [path, title] of Object.entries(GUIDES)) {
    await page.goto('/');
    await guides.locator(`a[href="${path}"]`).click();
    await expect(page).toHaveURL(path);
    await expect(heading(page, new RegExp(title))).toBeVisible();
    const create = page.getByRole('link', { name: 'Criar uma apresentação' });
    await expect(create).toHaveCount(2);
    for (const link of await create.all()) {
      await expect(link).toHaveAttribute('href', '/entrar?modo=criar');
    }
    // The other guides and the home page.
    const others = page.getByRole('navigation', { name: 'Leia também' }).getByRole('link');
    await expect(others).toHaveCount(Object.keys(GUIDES).length);

    // What search engines are told is on the page, word for word.
    const data = await page.locator('script[type="application/ld+json"]').textContent();
    const { '@graph': graph } = JSON.parse(data ?? '') as { '@graph': Record<string, never>[] };
    const { mainEntity } = graph.find((node) => node['@type'] === 'FAQPage') as unknown as {
      mainEntity: { name: string; acceptedAnswer: { text: string } }[];
    };
    expect(mainEntity.length, path).toBeGreaterThan(2);
    for (const { name, acceptedAnswer } of mainEntity) {
      await expect(page.getByRole('heading', { level: 3, name, exact: true })).toBeVisible();
      await expect(page.getByText(acceptedAnswer.text, { exact: true })).toBeVisible();
    }

    // Every picture arrives, though it waits for the reader to get near it.
    for (const picture of await page.locator('main img').all()) {
      await picture.scrollIntoViewIfNeeded();
      await expect
        .poll(() => picture.evaluate((image: HTMLImageElement) => image.naturalWidth))
        .toBeGreaterThan(0);
    }
  }

  // With no translation, the other language starts at its home page.
  await page.getByRole('link', { name: 'English' }).click();
  await expect(page).toHaveURL('/en');
});

test('privacy and terms say who to reach, or that nobody said', async ({ page }) => {
  const contact = process.env.CONTACT_EMAIL;
  for (const path of ['/privacidade', '/termos']) {
    await page.goto(path);
    if (contact) {
      await expect(page.getByRole('link', { name: contact })).toHaveAttribute(
        'href',
        `mailto:${contact}`,
      );
    } else {
      await expect(page.getByText('e-mail de contato ainda não foi informado')).toBeVisible();
      await expect(page.locator('a[href^="mailto:"]')).toHaveCount(0);
    }
    await page.getByRole('link', { name: 'Denunciar uma sala' }).click();
    await expect(heading(page, 'Denunciar uma sala')).toBeVisible();
  }
});

test('[S4] the public pages never scroll sideways, in both languages', async ({ browser }) => {
  test.setTimeout(180_000);
  for (const language of LANGUAGES) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await inLanguage(page, language);
    for (const [path, title] of Object.entries(PUBLIC_PAGES[language])) {
      await page.goto(path);
      await expect(heading(page, new RegExp(title))).toBeVisible();
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        expect(await layoutProblems(page), `${path} ${language} ${width}`).toEqual([]);
      }
    }
    await context.close();
  }
});

test('[S6] the public pages have no serious accessibility fault', async ({ browser }) => {
  test.setTimeout(180_000);
  for (const language of LANGUAGES) {
    for (const width of [390, 1280]) {
      const context = await browser.newContext({ viewport: { width, height: 900 } });
      const page = await context.newPage();
      await inLanguage(page, language);
      for (const [path, title] of Object.entries(PUBLIC_PAGES[language])) {
        await page.goto(path);
        await expect(heading(page, new RegExp(title))).toBeVisible();
        expect(await seriousViolations(page), `${path} ${language} ${width}`).toEqual([]);
      }
      await context.close();
    }
  }
});

test('a report from the audience page is stored with nothing about who sent it', async ({
  page,
  request,
}) => {
  const room = await openTestRoom(request);
  await page.goto(`/j/${room.code}`);
  await expect(heading(page, `Slide 1 ${room.titleOf(1)}`)).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);
  expect(await layoutProblems(page)).toEqual([]);
  await page.getByRole('link', { name: 'Denunciar esta sala' }).click();
  await expect(page).toHaveURL(`/denunciar?c=${room.code}`);
  await expect(page.getByLabel('Código da sala')).toHaveValue(room.code);

  const send = page.getByRole('button', { name: 'Enviar denúncia' });
  await send.click();
  await expect(page.getByRole('alert')).toContainText('Escolha um motivo');
  await page.getByLabel('Golpe ou link enganoso').check();
  const details = page.getByLabel('O que aconteceu (opcional)');
  await expect(details).toHaveAttribute('maxlength', '500');
  await details.fill('O link pede a senha do banco.');
  expect(await seriousViolations(page)).toEqual([]);
  expect(await layoutProblems(page)).toEqual([]);

  const sent = page.waitForRequest((each) => each.url().endsWith(`/api/j/${room.code}/flag`));
  await send.click();
  const flag = await sent;
  expect(flag.headers()['authorization']).toBeUndefined();
  expect(flag.postDataJSON()).toEqual({
    reason: 'phishing',
    details: 'O link pede a senha do banco.',
  });
  await expect(heading(page, 'Denúncia enviada')).toBeFocused();
  expect(await seriousViolations(page)).toEqual([]);

  const reports = await reportsAbout(request, room.owner.uid);
  expect(reports).toHaveLength(1);
  expect(Object.keys(reports[0]?.fields ?? {}).sort()).toEqual([
    'code',
    'createdAt',
    'details',
    'ownerUid',
    'reason',
    'roomId',
    'status',
  ]);
});

test('the report page tells each way it can fail', async ({ page }) => {
  await page.goto('/denunciar?c=ZZZZ');
  await page.getByLabel('Outro motivo').check();
  const send = page.getByRole('button', { name: 'Enviar denúncia' });
  const alert = page.getByRole('alert');

  // The real answer of the server for a code that no room has.
  await send.click();
  await expect(alert).toContainText('Não achamos essa sala');

  for (const [status, code, message] of [
    [410, 'gone', 'já saiu do ar'],
    [429, 'rate_limited', 'Muitas tentativas'],
  ] as const) {
    await page.route('**/api/j/*/flag', (route) =>
      route.fulfill({ status, json: { error: { code, message: code } } }),
    );
    await send.click();
    await expect(alert).toContainText(message);
    await page.unroute('**/api/j/*/flag');
  }

  await page.context().setOffline(true);
  await send.click();
  await expect(alert).toContainText('Sem conexão');
  await page.context().setOffline(false);
});

test('deleting the account through the panel leaves nothing behind', async ({
  browser,
  request,
}) => {
  test.setTimeout(150_000);
  const room = await openTestRoom(request);
  const { owner } = room;
  const flagged = await request.post(`/api/j/${room.code}/flag`, {
    data: { reason: 'other' },
    headers: { 'cf-connecting-ip': '203.0.113.7' },
  });
  expect(flagged.status()).toBe(204);
  expect(await reportsAbout(request, owner.uid)).toHaveLength(1);

  const painel = await Painel.open(browser);
  const { page } = painel;
  await painel.signIn(owner);
  await painel.page.getByRole('link', { name: /Sua conta/ }).click();
  await expect(painel.heading('Sua conta')).toBeVisible();
  await expect(page.getByText('1 de 10 apresentações salvas')).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);
  expect(await layoutProblems(page)).toEqual([]);

  const action = painel.button('Excluir minha conta');
  await action.click();
  await expect(page.getByRole('alert')).toContainText('Digite a palavra EXCLUIR');
  await painel.field('Digite EXCLUIR para confirmar').fill('apagar');
  await action.click();
  await expect(page.getByRole('alert')).toContainText('Digite a palavra EXCLUIR');
  expect(await documentStatus(request, `users/${owner.uid}`)).toBe(200);

  await painel.field('Digite EXCLUIR para confirmar').fill('EXCLUIR');
  await action.click();
  await expect(painel.heading('Conta excluída')).toBeVisible({ timeout: 60_000 });
  expect(await seriousViolations(page)).toEqual([]);

  await expectErased(request, owner, room);
  expect(await page.evaluate(() => Object.keys(localStorage))).not.toContain('slidezap.deleting');
  expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
  expect(painel.errors).toEqual([]);

  await page.getByRole('link', { name: 'Ir para a página inicial' }).click();
  await expect(heading(page, /Sua apresentação ao vivo/)).toBeVisible();
  await page.goto(`/j/${room.code}`);
  await expect(page.getByText('Esta palestra já saiu do ar.')).toBeVisible();
  await painel.close();
});

test('a deletion interrupted by a reload is finished later', async ({ browser, request }) => {
  test.setTimeout(150_000);
  const owner = await newOwner(request);
  await prepareDeck(request, owner);

  const painel = await Painel.open(browser);
  const { page } = painel;
  await painel.signIn(owner);
  await page.goto('/app/conta');
  await expect(painel.heading('Sua conta')).toBeVisible();

  // The first request leaves the account marked and most of it in place; the next never answers.
  let calls = 0;
  await page.route('**/api/me', async (route) => {
    if (route.request().method() !== 'DELETE') return route.continue();
    calls += 1;
    if (calls > 1) return;
    await setStatus(request, owner.uid, 'deleting');
    await route.fulfill({ json: { done: false } });
  });
  await painel.field('Digite EXCLUIR para confirmar').fill('EXCLUIR');
  await painel.button('Excluir minha conta').click();
  await expect(painel.heading('Apagando os seus dados')).toBeVisible();
  await expect(page.getByRole('progressbar')).toBeVisible();
  await expect(page.getByText('Parte 2.')).toBeVisible();
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  expect(await decksOf(request, owner.uid)).toHaveLength(1);

  // Even the dashboard sends them back to finish.
  await page.goto('/app');
  await expect(page).toHaveURL('/app/conta');
  await expect(painel.heading('Exclusão pela metade')).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);
  expect(await layoutProblems(page)).toEqual([]);

  await painel.button('Concluir a exclusão').click();
  await expect(painel.heading('Conta excluída')).toBeVisible({ timeout: 60_000 });
  expect(await decksOf(request, owner.uid)).toEqual([]);
  expect(await documentStatus(request, `users/${owner.uid}`)).toBe(404);
  expect(await authUserExists(request, owner.uid)).toBe(false);
  await painel.close();
});

test('an account being deleted leads any panel screen to the end of it', async ({
  browser,
  request,
}) => {
  const owner = await newOwner(request);
  const painel = await Painel.open(browser);
  const { page } = painel;
  await painel.signIn(owner);
  // With an answer still on its way, the dashboard would leave by itself during the reload.
  await expect(page.getByText('0 de 10 espaços usados')).toBeVisible();

  // Started somewhere else: this browser learns it from the server's 410.
  await setStatus(request, owner.uid, 'deleting');
  // The page leaves for the other one before it has finished loading.
  await page.reload({ waitUntil: 'commit' });
  await expect(page).toHaveURL('/app/conta');
  await expect(painel.heading('Exclusão pela metade')).toBeVisible();
  await painel.button('Concluir a exclusão').click();
  await expect(painel.heading('Conta excluída')).toBeVisible({ timeout: 60_000 });
  expect(await documentStatus(request, `users/${owner.uid}`)).toBe(404);
  expect(await authUserExists(request, owner.uid)).toBe(false);
  await painel.close();
});

test('an old sign-in is proven again before anything is erased', async ({ browser, request }) => {
  const owner = await newOwner(request);
  const painel = await Painel.open(browser);
  const { page } = painel;
  await painel.signIn(owner);
  // Ten minutes later, by the clock of the browser.
  await page.clock.setSystemTime(Date.now() + 10 * 60_000);
  await page.goto('/app/conta');
  await expect(painel.heading('Sua conta')).toBeVisible();

  await painel.field('Digite EXCLUIR para confirmar').fill('EXCLUIR');
  await painel.field('Senha').fill('not-the-password');
  await painel.button('Excluir minha conta').click();
  await expect(page.getByRole('alert')).toContainText('E-mail ou senha não conferem');
  expect(await documentStatus(request, `users/${owner.uid}`)).toBe(200);

  await painel.field('Senha').fill(PASSWORD);
  await painel.button('Excluir minha conta').click();
  await expect(painel.heading('Conta excluída')).toBeVisible({ timeout: 60_000 });
  expect(await authUserExists(request, owner.uid)).toBe(false);
  await painel.close();
});

test('a blocked account is told so and can still be deleted', async ({ browser, request }) => {
  const owner = await newOwner(request);
  await setStatus(request, owner.uid, 'blocked');

  const painel = await Painel.open(browser);
  const { page } = painel;
  await page.goto('/entrar');
  await painel.fillCredentials(owner.email, owner.password);
  await painel.button('Entrar').click();
  await expect(painel.heading('Conta bloqueada')).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);
  await page.getByRole('link', { name: 'Excluir conta' }).click();
  await expect(painel.heading('Sua conta')).toBeVisible();
  await expect(page.getByText('ficam guardados o identificador dela e o bloqueio')).toBeVisible();
  await painel.field('Digite EXCLUIR para confirmar').fill('EXCLUIR');
  await painel.button('Excluir minha conta').click();
  await expect(painel.heading('Conta excluída')).toBeVisible({ timeout: 60_000 });
  expect(await authUserExists(request, owner.uid)).toBe(false);
  // The block stays, and nothing else.
  expect(await documentStatus(request, `users/${owner.uid}`)).toBe(200);
  await painel.close();
});

test('someone on the waiting list can delete their sign-in', async ({ browser, request }) => {
  const owner = await newOwner(request, { invited: false });
  const painel = await Painel.open(browser);
  const { page } = painel;
  await page.goto('/entrar');
  await painel.fillCredentials(owner.email, owner.password);
  await painel.button('Entrar').click();
  await expect(painel.heading('Você está na lista de espera')).toBeVisible();
  await page.getByRole('link', { name: 'Excluir conta' }).click();
  await painel.field('Digite EXCLUIR para confirmar').fill('EXCLUIR');
  await painel.button('Excluir minha conta').click();
  await expect(painel.heading('Conta excluída')).toBeVisible({ timeout: 60_000 });
  expect(await authUserExists(request, owner.uid)).toBe(false);
  await painel.close();
});

test('an upload refused for lack of space does not promise another hour', async ({
  browser,
  request,
}) => {
  const owner = await newOwner(request);
  const painel = await Painel.open(browser);
  const { page } = painel;
  await painel.signIn(owner);
  await page.route('**/api/decks', (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({ status: 503, json: { error: { code: 'quota_reached' } } })
      : route.continue(),
  );
  const { makeTestPdf } = await import('../../scripts/make-test-pdf.mjs');
  await painel.choose(painel.button('Escolher arquivo'), {
    name: 'curta.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await makeTestPdf({ pages: 2 })),
  });
  await expect(page.getByRole('alert')).toContainText('espaço gratuito para imagens acabou');
  await painel.close();
});
