<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { PUBLIC_GOOGLE_LOGIN } from '$app/env/public';
  import { api, errorMessage } from '#lib/api/index.ts';
  import { storeSentAt } from '#lib/auth/cooldown.ts';
  import { safeNext } from '#lib/auth/next.ts';
  import { authProblem, type AuthProblem } from '#lib/auth/problems.ts';
  import {
    deleteSignIn,
    sendReset,
    session,
    signIn,
    signInWithGoogle,
    signOut,
    signUp,
    startSession,
    type PendingLink,
  } from '#lib/auth/session.svelte.ts';
  import { locale } from '#lib/i18n/locale.svelte.ts';
  import { panel } from '#lib/i18n/panel/index.ts';
  import ConfirmEmail from '#lib/panel/ConfirmEmail.svelte';
  import Verificacao from '#lib/panel/Verificacao.svelte';
  import { PAGES } from '#lib/site/addresses.ts';
  import Aviso from '#lib/ui/Aviso.svelte';
  import Botao from '#lib/ui/Botao.svelte';
  import Campo from '#lib/ui/Campo.svelte';
  import Logo from '#lib/ui/Logo.svelte';
  import MarcaGoogle from '#lib/ui/MarcaGoogle.svelte';
  import Slide from '#lib/ui/Slide.svelte';

  type Mode = 'signin' | 'signup' | 'reset' | 'verify' | 'check';

  const PASSWORD_MIN = 10;
  const MODES: Record<string, Mode> = {
    criar: 'signup',
    recuperar: 'reset',
    confirmar: 'verify',
    conferir: 'check',
  };

  const t = $derived(panel().auth);
  const home = $derived(PAGES.home[locale.current]);
  const google = PUBLIC_GOOGLE_LOGIN === 'on';
  const asked = MODES[page.url.searchParams.get('modo') ?? ''] ?? 'signin';

  let mode = $state<Mode>(asked === 'verify' || asked === 'check' ? 'signin' : asked);
  let starting = $state(true);
  let busy = $state(false);
  let name = $state('');
  let email = $state('');
  let password = $state('');
  let again = $state('');
  let checked = $state(false);
  let problem = $state<AuthProblem | 'linkNeeded' | 'throwaway' | null>(null);
  let resetSent = $state(false);
  let inviteOnly = $state(false);
  /** Set when a new account has to pass the check that whoever opens it is a person. */
  let siteKey = $state<string | null>(null);
  let token = $state<string | null>(null);
  /** Tokens spent by the form; each one takes its widget with it. */
  let spent = $state(0);
  let joinError = $state<unknown>(null);
  let pending: PendingLink | null = null;
  let heading = $state<HTMLElement>();

  const title = $derived(
    {
      signin: t.signInTitle,
      signup: t.signUpTitle,
      reset: t.resetTitle,
      verify: t.verifyTitle,
      check: t.checkTitle,
    }[mode],
  );

  const nameError = $derived(
    checked && mode === 'signup' && !name.trim() ? t.missingName : undefined,
  );
  const emailError = $derived(
    checked && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ? t.badEmail : undefined,
  );
  const passwordError = $derived.by(() => {
    if (!checked || mode === 'reset') return undefined;
    if (mode === 'signup') return password.length < PASSWORD_MIN ? t.shortPassword : undefined;
    return password ? undefined : t.missingPassword;
  });
  const againError = $derived(
    checked && mode === 'signup' && again !== password ? t.differentPasswords : undefined,
  );
  const checkError = $derived(
    checked && mode === 'signup' && siteKey && !token ? t.checkMissing : undefined,
  );
  const message = $derived.by(() => {
    if (problem === null) return null;
    if (problem === 'throwaway') return t.throwaway;
    if (problem === 'linkNeeded' || problem === 'otherMethod') return t.linkNeeded;
    return t.problems[problem];
  });

  const leave = () =>
    // eslint-disable-next-line svelte/no-navigation-without-resolve -- checked to be a local path
    goto(safeNext(page.url.searchParams.get('next'), resolve('/app')), { replaceState: true });

  onMount(async () => {
    try {
      await startSession();
      if (session.user) {
        if (asked === 'verify' && !session.user.emailVerified) mode = 'verify';
        else if (asked === 'check') return await askCheck();
        else return await leave();
      }
    } catch (error) {
      problem = authProblem(error);
    }
    starting = false;
    api.config().then(
      (config) => {
        inviteOnly = config.signupMode === 'invite';
        siteKey = config.signupCheck;
      },
      // Whoever signs up without the check is asked for it before the panel.
      () => {},
    );
  });

  /** The panel found no account for who is signed in. */
  async function askCheck() {
    joinError = null;
    mode = 'check';
    try {
      siteKey = (await api.config()).signupCheck;
      // Turned off meanwhile: the visit to the panel creates the account.
      if (!siteKey) return await leave();
    } catch (error) {
      joinError = error;
    }
    starting = false;
  }

  async function join(passed: string | null) {
    if (!passed) return;
    busy = true;
    try {
      await api.join(passed);
      await leave();
    } catch (error) {
      joinError = error;
    }
    busy = false;
  }

  async function show(next: Mode) {
    mode = next;
    checked = false;
    problem = null;
    resetSent = false;
    password = again = '';
    token = null;
    await tick();
    heading?.focus();
  }

  async function run(action: () => Promise<void>) {
    busy = true;
    problem = null;
    try {
      await action();
    } catch (error) {
      problem = authProblem(error);
    }
    busy = false;
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget as HTMLFormElement;
    checked = true;
    await tick();
    const invalid = form.querySelector<HTMLInputElement>('[aria-invalid="true"]');
    if (invalid) {
      invalid.focus();
      return;
    }
    if (checkError) return;
    const address = email.trim();
    await run(async () => {
      if (mode === 'signin') {
        await signIn(address, password, pending ?? undefined);
        await leave();
      } else if (mode === 'signup') {
        const sent = await signUp(name.trim(), address, password, locale.current);
        if (!(await openAccount())) return;
        if (sent) storeSentAt(Date.now());
        await show('verify');
      } else {
        await sendReset(address, locale.current);
        resetSent = true;
      }
    });
  }

  const withGoogle = () =>
    run(async () => {
      pending = await signInWithGoogle(locale.current);
      if (pending) {
        problem = 'linkNeeded';
        return;
      }
      if (await openAccount()) await leave();
    });

  /**
   * With the check of the form. Without it, or if it fails, the panel asks for another one. False
   * when the address is of a throwaway service: the sign-in goes away, and the form stays.
   */
  async function openAccount(): Promise<boolean> {
    const me = token ? await api.join(token).catch(() => null) : null;
    if (me?.status !== 'refused') return true;
    await deleteSignIn().catch(signOut);
    problem = 'throwaway';
    checked = false;
    token = null;
    spent += 1;
    return false;
  }

  async function another() {
    await signOut();
    await show('signin');
  }
</script>

<svelte:head>
  <title>{mode === 'signin' ? t.headTitle : title} · SlideZap</title>
</svelte:head>

<main class="entrar">
  <div class="chamada">
    <!-- A full load: the site has its own content policy. -->
    <!-- eslint-disable svelte/no-navigation-without-resolve -- no base path here -->
    <a class="marca" href={home}><Logo /></a>
    <h1 bind:this={heading} tabindex="-1">{title}</h1>
    <div class="exemplo" aria-hidden="true">
      <Slide numero={1} titulo={t.exampleSlide} />
    </div>
    <p class="plateia">{t.watching} <a href={home}>{t.typeCode}</a></p>
    <!-- eslint-enable svelte/no-navigation-without-resolve -->
  </div>

  <div class="formulario">
    <div class="coluna">
      {#if starting}
        <p role="status">{panel().loading}</p>
      {:else if mode === 'verify'}
        <p class="quebra">{t.verifyLead(session.user?.email ?? '')}</p>
        <p>{t.verifySpam}</p>
        <ConfirmEmail onconfirmed={leave} />
        <button type="button" class="ligacao" onclick={leave}>{t.later}</button>
        <button type="button" class="ligacao" onclick={another}>{t.otherAccount}</button>
      {:else if mode === 'check'}
        <p>{t.checkLead}</p>
        {#if joinError !== null}
          <Aviso tipo="erro">{errorMessage(joinError)}</Aviso>
          <Botao onclick={askCheck}>{panel().retry}</Botao>
        {:else if busy}
          <p role="status">{t.creating}</p>
        {:else if siteKey}
          <Verificacao {siteKey} ontoken={join} />
        {/if}
        <button type="button" class="ligacao" onclick={another}>{t.otherAccount}</button>
      {:else}
        {#if google && mode !== 'reset'}
          <Botao variante="claro" class="largo" disabled={busy} onclick={withGoogle}>
            <MarcaGoogle />
            {t.google}
          </Botao>
          <p>{t.orEmail}</p>
        {/if}
        {#if mode === 'reset'}
          <p>{t.resetLead}</p>
        {:else if mode === 'signup' && inviteOnly}
          <p>{t.inviteOnly}</p>
        {/if}

        <form onsubmit={submit} novalidate>
          {#if mode === 'signup'}
            <Campo
              rotulo={t.name}
              bind:valor={name}
              erro={nameError}
              autocomplete="name"
              maxlength={120}
              required
            />
          {/if}
          <Campo
            rotulo={t.email}
            type="email"
            bind:valor={email}
            erro={emailError}
            autocomplete="email"
            autocapitalize="off"
            spellcheck="false"
            required
          />
          {#if mode !== 'reset'}
            <Campo
              rotulo={t.password}
              type="password"
              bind:valor={password}
              erro={passwordError}
              dica={mode === 'signup' ? t.passwordHint : undefined}
              autocomplete={mode === 'signup' ? 'new-password' : 'current-password'}
              required
            />
          {/if}
          {#if mode === 'signup'}
            <Campo
              rotulo={t.passwordAgain}
              type="password"
              bind:valor={again}
              erro={againError}
              autocomplete="new-password"
              required
            />
            {#if siteKey}
              {#key spent}
                <Verificacao {siteKey} ontoken={(value) => (token = value)} />
              {/key}
              {#if checkError}
                <Aviso tipo="erro">{checkError}</Aviso>
              {/if}
            {/if}
          {/if}
          {#if mode === 'signin'}
            <button type="button" class="ligacao" onclick={() => show('reset')}>{t.forgot}</button>
          {/if}

          {#if message}
            <Aviso tipo="erro">{message}</Aviso>
          {/if}
          {#if resetSent}
            <Aviso tipo="sucesso">{t.resetSent}</Aviso>
          {/if}

          <Botao type="submit" class="largo" disabled={busy}>
            {#if mode === 'signin'}
              {busy ? t.signingIn : t.signIn}
            {:else if mode === 'signup'}
              {busy ? t.creating : t.create}
            {:else}
              {busy ? panel().loading : t.sendLink}
            {/if}
          </Botao>
        </form>

        {#if mode === 'signin'}
          <p>
            {t.noAccount}
            <button type="button" class="ligacao" onclick={() => show('signup')}>{t.create}</button>
          </p>
        {:else if mode === 'signup'}
          <p>
            {t.hasAccount}
            <button type="button" class="ligacao" onclick={() => show('signin')}>{t.signIn}</button>
          </p>
        {:else}
          <p>
            <button type="button" class="ligacao" onclick={() => show('signin')}>
              {t.backToSignIn}
            </button>
          </p>
        {/if}
      {/if}
    </div>
  </div>
</main>

<style>
  .entrar {
    display: grid;
    grid-template-columns: minmax(0, 1.34fr) minmax(0, 1fr);
    min-height: 100vh;
  }

  .chamada {
    display: flex;
    flex-direction: column;
    padding: 20px var(--margem) 24px;
    background: var(--azul);
    color: var(--tinta);
    container-type: inline-size;
  }

  .marca {
    --logo-letra: var(--tinta);
    --logo-bloco: var(--tinta);
    --logo-zap: var(--azul);
    align-self: flex-start;
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    font-size: 38px;
    line-height: 1;
    text-decoration: none;
  }

  /* The longest word must fit the column, so the size follows its width. */
  h1 {
    margin: 24px 0 26px;
    font-size: min(112px, 17cqi);
    line-height: 0.82;
  }

  .exemplo {
    width: 66%;
    margin: auto 0 0 calc(-1 * var(--margem));
  }

  .exemplo :global(.slide) {
    background: var(--tinta);
    color: var(--papel);
  }

  .plateia {
    margin-top: 24px;
  }

  .plateia a {
    font-weight: 700;
  }

  .formulario {
    display: flex;
    flex-direction: column;
    justify-content: center;
    padding: var(--margem) 56px;
    background: var(--violeta);
    color: var(--papel);
    --botao-fundo: var(--azul);
    --botao-texto: var(--tinta);
  }

  .coluna,
  form {
    display: grid;
    gap: 14px;
  }

  .coluna {
    width: 100%;
    max-width: 440px;
  }

  .coluna :global(.largo) {
    width: 100%;
  }

  .coluna :global(.confirmar .acoes) {
    flex-direction: column;
  }

  .quebra {
    overflow-wrap: anywhere;
  }

  .ligacao {
    justify-self: start;
    min-height: 44px;
    padding: 0;
    border: 0;
    background: none;
    font-weight: 700;
    text-align: left;
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  p .ligacao {
    min-height: 44px;
  }

  @media (max-width: 760px) {
    .entrar {
      grid-template-columns: minmax(0, 1fr);
      min-height: 0;
    }

    .exemplo {
      width: 56%;
    }

    .formulario {
      padding: 32px var(--margem);
    }
  }
</style>
