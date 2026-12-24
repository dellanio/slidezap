/*
 * Opening an account: the password typed twice, and the check that whoever does it is a person.
 * The check is of another company, so its script is replaced by one the test answers for. What the
 * server does with the answer is tested with the Worker.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import type { MeResponse } from '../../packages/protocol/src/api.ts';
import { confirmEmail, invite, newEmail, newOwner, PASSWORD } from './support/account.ts';
import { layoutProblems, Painel } from './support/panel.ts';

const SCRIPT = 'https://challenges.cloudflare.com/**';
const STAND_IN = `
  window.widgets = [];
  window.turnstile = {
    render(element, options) {
      element.append('widget');
      return String(window.widgets.push({ element, options, live: true }) - 1);
    },
    remove(id) {
      window.widgets[id].element.textContent = '';
      window.widgets[id].live = false;
    },
  };
`;

interface Widget {
  live: boolean;
  options: {
    sitekey: string;
    action: string;
    language: string;
    callback(token: string): void;
    'expired-callback'(): void;
  };
}

/** Turns the check on for this page alone. */
async function withCheck(page: Page): Promise<void> {
  await page.route('**/api/config', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ json: { ...(await response.json()), signupCheck: 'site-key' } });
  });
  await page.route(SCRIPT, (route) =>
    route.fulfill({ contentType: 'text/javascript', body: STAND_IN }),
  );
}

const widgets = (page: Page) =>
  page.evaluate(() =>
    ((window as unknown as { widgets?: Widget[] }).widgets ?? [])
      .filter((widget) => widget.live)
      .map(({ options: { sitekey, action, language } }) => ({ sitekey, action, language })),
  );

/** What the widget tells the page: a token, or that the last one is no longer good. */
const say = (page: Page, token: string | null) =>
  page.evaluate((value) => {
    const all = (window as unknown as { widgets: Widget[] }).widgets;
    const { options } = all.findLast((widget) => widget.live)!;
    if (value === null) options['expired-callback']();
    else options.callback(value);
  }, token);

const tokensSent = (page: Page) => {
  const sent: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'POST' || !request.url().endsWith('/api/me')) return;
    sent.push((request.postDataJSON() as { token: string }).token);
  });
  return sent;
};

test('a new account takes the password twice', async ({ browser, request }) => {
  const email = newEmail();
  await invite(request, email);
  const painel = await Painel.open(browser);
  const { page } = painel;
  const signUps: string[] = [];
  page.on('request', (sent) => {
    if (sent.url().includes('accounts:signUp')) signUps.push(sent.url());
  });

  await page.goto('/entrar?modo=criar');
  const again = painel.field('Repita a senha');
  await expect(again).toHaveAttribute('autocomplete', 'new-password');
  await expect(again).toHaveAttribute('type', 'password');
  await painel.field('Nome').fill('Marina Exemplo');
  await painel.fillCredentials(email, PASSWORD);

  const message = page.getByText('As duas senhas precisam ser iguais.');
  for (const wrong of ['', `${PASSWORD}x`]) {
    await again.fill(wrong);
    await painel.button('Criar conta').click();
    await expect(message).toBeVisible();
    await expect(again).toBeFocused();
  }
  expect(signUps).toEqual([]);

  // Nothing typed stays behind when the form changes.
  await painel.button('Entrar').click();
  await expect(painel.heading('Entre para criar suas apresentações')).toBeVisible();
  await expect(again).toHaveCount(0);
  await painel.button('Criar conta').click();
  await expect(again).toHaveValue('');

  await painel.fillCredentials(email, PASSWORD);
  await again.fill(PASSWORD);
  await expect(message).toHaveCount(0);
  await painel.button('Criar conta').click();
  await expect(painel.heading('Confirme seu e-mail')).toBeVisible();
  expect(signUps).toHaveLength(1);
  expect(painel.errors).toEqual([]);
  await painel.close();
});

test('sign-up waits for the check, and opens the account with it', async ({ browser, request }) => {
  const email = newEmail();
  await invite(request, email);
  const painel = await Painel.open(browser);
  const { page } = painel;
  await withCheck(page);
  const sent = tokensSent(page);

  await page.goto('/entrar');
  await expect(painel.heading('Entre para criar suas apresentações')).toBeVisible();
  await expect(page.getByText('widget', { exact: true })).toHaveCount(0);
  await painel.button('Criar conta').click();
  await expect
    .poll(() => widgets(page))
    .toEqual([{ sitekey: 'site-key', action: 'signup', language: 'pt-br' }]);

  await painel.field('Nome').fill('Marina Exemplo');
  await painel.fillCredentials(email, PASSWORD);
  await painel.field('Repita a senha').fill(PASSWORD);
  const missing = page.getByText('Espere a verificação acima terminar para criar a conta.');
  await painel.button('Criar conta').click();
  await expect(missing).toBeVisible();

  // A token that ran out is as good as none.
  await say(page, 'too-old');
  await expect(missing).toHaveCount(0);
  await say(page, null);
  await painel.button('Criar conta').click();
  await expect(missing).toBeVisible();
  await expect(painel.heading('Crie sua conta')).toBeVisible();
  expect(sent).toEqual([]);

  await say(page, 'token-1');
  await painel.button('Criar conta').click();
  await expect(painel.heading('Confirme seu e-mail')).toBeVisible();
  expect(sent).toEqual(['token-1']);

  await confirmEmail(request, email);
  await painel.button('Já confirmei').click();
  await expect(painel.heading('Minhas apresentações')).toBeVisible();
  expect(painel.errors).toEqual([]);
  await painel.close();
});

test('who signs in with no account yet passes the check before the panel', async ({
  browser,
  request,
}) => {
  const owner = await newOwner(request);
  const painel = await Painel.open(browser);
  const { page } = painel;
  await withCheck(page);
  const sent = tokensSent(page);
  let joined = false;
  await page.route('**/api/me', async (route) => {
    if (route.request().method() === 'POST') {
      if (sent.length === 1) {
        const error = { code: 'check_failed', message: 'x' };
        return route.fulfill({ status: 403, json: { error } });
      }
      joined = true;
    }
    const response = await route.fetch();
    const me = (await response.json()) as MeResponse;
    return route.fulfill({ json: joined ? me : { ...me, status: 'check' } });
  });

  // The panel sends to the sign-in page, whose policy is the only one that lets the check in.
  await page.goto('/app?x=1');
  await expect(painel.heading('Entre para criar suas apresentações')).toBeVisible();
  await painel.fillCredentials(owner.email, owner.password);
  await painel.button('Entrar').click();

  await expect(painel.heading('Só falta uma verificação')).toBeVisible();
  await expect(page).toHaveURL(/\/entrar\?modo=conferir&next=%2Fapp%3Fx%3D1$/);
  await expect.poll(() => widgets(page)).toHaveLength(1);
  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await layoutProblems(page), `at ${width}`).toEqual([]);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }

  await say(page, 'token-1');
  await expect(page.getByRole('alert')).toContainText('A verificação não foi aceita.');
  await painel.button('Tentar de novo').click();
  await expect.poll(() => widgets(page)).toHaveLength(1);
  await say(page, 'token-2');
  await expect(painel.heading('Minhas apresentações')).toBeVisible();
  await expect(page).toHaveURL(/\/app\?x=1$/);
  expect(sent).toEqual(['token-1', 'token-2']);
  expect(painel.errors).toEqual([]);
  await painel.close();
});

/** The server refuses the address: its list of throwaway services is tested with the Worker. */
async function refuseAddress(page: Page): Promise<void> {
  await page.route('**/api/me', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ json: { ...(await response.json()), status: 'refused' } });
  });
}

test('a throwaway address is refused in the form, and its sign-in goes away', async ({
  browser,
  request,
}) => {
  const email = newEmail();
  const painel = await Painel.open(browser);
  const { page } = painel;
  await withCheck(page);
  await refuseAddress(page);
  await page.goto('/entrar?modo=criar');
  await painel.field('Nome').fill('Marina Exemplo');
  await painel.fillCredentials(email, PASSWORD);
  await painel.field('Repita a senha').fill(PASSWORD);
  await expect.poll(() => widgets(page)).toHaveLength(1);
  await say(page, 'token-1');
  await painel.button('Criar conta').click();

  await expect(page.getByRole('alert')).toHaveText(
    'Este e-mail é de um serviço temporário. Para criar a conta, use o seu e-mail.',
  );
  await expect(painel.heading('Crie sua conta')).toBeVisible();
  await expect(painel.field('E-mail')).toHaveValue(email);
  expect(await layoutProblems(page)).toEqual([]);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  // The address is free again, and the spent token was left behind with its widget.
  await expect.poll(() => widgets(page)).toHaveLength(1);
  await page.unroute('**/api/me');
  await invite(request, email);
  await painel.button('Criar conta').click();
  await expect(
    page.getByText('Espere a verificação acima terminar para criar a conta.'),
  ).toBeVisible();
  await say(page, 'token-2');
  await painel.button('Criar conta').click();
  await expect(painel.heading('Confirme seu e-mail')).toBeVisible();
  expect(painel.errors).toEqual([]);
  await painel.close();
});

test('who signs in with a throwaway address is told, and can leave', async ({
  browser,
  request,
}) => {
  const owner = await newOwner(request, { invited: false });
  const painel = await Painel.open(browser);
  const { page } = painel;
  await refuseAddress(page);
  await page.goto('/entrar');
  await painel.fillCredentials(owner.email, owner.password);
  await painel.button('Entrar').click();
  await expect(painel.heading('Use o seu e-mail')).toBeVisible();
  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await layoutProblems(page), `at ${width}`).toEqual([]);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }

  await page.getByRole('link', { name: 'Excluir conta' }).click();
  await expect(page.getByText('Este e-mail é de um serviço temporário:')).toBeVisible();
  await page.goto('/app');
  await page.getByRole('main').getByRole('button', { name: 'Sair' }).click();
  await expect(painel.heading('Entre para criar suas apresentações')).toBeVisible();
  expect(painel.errors).toEqual([]);
  await painel.close();
});

test('a check that does not load says what to do about it', async ({ browser }) => {
  const painel = await Painel.open(browser);
  const { page } = painel;
  await withCheck(page);
  let blocked = true;
  await page.route(SCRIPT, (route) => (blocked ? route.abort() : route.fallback()));

  await page.goto('/entrar?modo=criar');
  await expect(page.getByRole('alert')).toContainText('A verificação não carregou.');
  blocked = false;
  await painel.button('Tentar de novo').click();
  await expect.poll(() => widgets(page)).toHaveLength(1);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await painel.close();
});
