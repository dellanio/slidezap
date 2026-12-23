<!--
  The account page stands outside the panel's layout (`@`): the panel is shut to blocked, waiting
  and half-deleted accounts, and all of them must still be able to delete what there is of them.
-->
<script lang="ts">
  import '#lib/styles/fonts-500.css';
  import { onMount, tick, untrack } from 'svelte';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { authProblem } from '#lib/auth/problems.ts';
  import {
    deleteSignIn,
    lastSignIn,
    reauthenticate,
    reauthenticateWithGoogle,
    session,
    signInMethods,
    startSession,
  } from '#lib/auth/session.svelte.ts';
  import { api, ApiError, errorMessage } from '#lib/api/index.ts';
  import { locale } from '#lib/i18n/locale.svelte.ts';
  import { panel } from '#lib/i18n/panel/index.ts';
  import { account, clearAccount, loadAccount } from '#lib/panel/account.svelte.ts';
  import {
    clearPanelStorage,
    deletionPending,
    eraseData,
    markDeletion,
    needsRecentSignIn,
    removeSignIn,
    Unfinished,
  } from '#lib/panel/deletion.ts';
  import PanelTop from '#lib/panel/PanelTop.svelte';
  import { signOutAndLeave } from '#lib/panel/signOut.ts';
  import { PAGES } from '#lib/site/addresses.ts';
  import Aviso from '#lib/ui/Aviso.svelte';
  import Bloco from '#lib/ui/Bloco.svelte';
  import Botao from '#lib/ui/Botao.svelte';
  import Campo from '#lib/ui/Campo.svelte';
  import Rodape from '#lib/ui/Rodape.svelte';

  /** What the person types, and what the contract of `DELETE /api/me` expects. */
  const WORD = 'EXCLUIR';

  type Phase =
    'loading' | 'error' | 'ready' | 'resume' | 'deleting' | 'signInLeft' | 'done' | 'signedOut';

  const t = $derived(panel().account);
  const remove = $derived(t.remove);
  const me = $derived(account.me);
  const uid = $derived(session.user?.uid ?? null);

  let phase = $state<Phase>('loading');
  let failure = $state<unknown>(null);
  /** Kept from the start: the session is gone by the time the sign-in is removed. */
  let owner = '';
  let methods = $state({ password: false, google: false });
  /** The last sign-in is too old for Firebase to remove the user without asking again. */
  let stale = $state(false);
  let word = $state('');
  let password = $state('');
  let checked = $state(false);
  let busy = $state(false);
  let problem = $state<string | null>(null);
  let part = $state(1);
  let heading = $state<HTMLElement>();
  /** Set while the sign-in is being removed, so that losing the session does not redirect. */
  let leaving = false;

  const wrongWord = $derived(
    checked && phase === 'ready' && word.trim().toUpperCase() !== WORD
      ? remove.wrongWord
      : undefined,
  );
  const missingPassword = $derived(
    checked && stale && methods.password && !password ? panel().auth.missingPassword : undefined,
  );
  const titles = $derived<Partial<Record<Phase, string>>>({
    resume: remove.resumeTitle,
    deleting: remove.working,
    signInLeft: remove.signInTitle,
    done: remove.doneTitle,
  });

  async function show(next: Phase) {
    phase = next;
    checked = false;
    await tick();
    heading?.focus();
  }

  async function load(id: string) {
    owner = id;
    phase = 'loading';
    failure = null;
    try {
      methods = await signInMethods();
      stale = needsRecentSignIn(await lastSignIn(), Date.now());
      // Asked before the server: a visit could create anew an account that was just erased.
      if (deletionPending(id)) return void show('resume');
      await loadAccount();
      phase = 'ready';
    } catch (error) {
      if (error instanceof ApiError && error.code === 'account_deleting')
        return void show('resume');
      failure = error;
      phase = 'error';
    }
  }

  onMount(() => {
    startSession().catch((error: unknown) => {
      failure = error;
      phase = 'error';
    });
  });

  $effect(() => {
    if (!session.ready) return;
    const id = uid;
    untrack(() => {
      if (id) {
        if (id !== owner) load(id);
        return;
      }
      if (leaving) return;
      phase = 'signedOut';
      clearAccount();
      const next = encodeURIComponent(resolve('/app/conta'));
      // eslint-disable-next-line svelte/no-navigation-without-resolve -- the path is resolved
      goto(`${resolve('/entrar')}?next=${next}`, { replaceState: true });
    });
  });

  const authMessage = (error: unknown) => {
    const found = authProblem(error);
    return panel().auth.problems[found === 'otherMethod' ? 'unknown' : found];
  };

  async function proceed(proof: 'password' | 'google') {
    if (busy) return;
    const from = phase;
    checked = true;
    problem = null;
    if (wrongWord) return document.getElementById('palavra')?.focus();

    // Before the first wait, so that a second click finds the door shut.
    busy = true;
    try {
      // Asked before anything is erased, so that the deletion does not stop at its last step.
      if (!stale && needsRecentSignIn(await lastSignIn(), Date.now())) {
        stale = true;
        checked = false;
        return;
      }
      if (stale) {
        if (proof === 'password' && !password) return document.getElementById('senha')?.focus();
        if (proof === 'password') await reauthenticate(password);
        else await reauthenticateWithGoogle(locale.current);
        stale = false;
        password = '';
      }
    } catch (error) {
      problem = authMessage(error);
      return;
    } finally {
      busy = false;
    }

    if (from === 'signInLeft') await forgetSignIn();
    else await erase();
  }

  async function erase() {
    part = 1;
    await show('deleting');
    try {
      await eraseData(api, {
        onAnswer: (calls) => {
          markDeletion(owner);
          part = calls + 1;
        },
      });
    } catch (error) {
      problem = `${remove.stopped} ${
        error instanceof Unfinished ? remove.unfinished : errorMessage(error)
      }`;
      return show(deletionPending(owner) ? 'resume' : 'ready');
    }
    await forgetSignIn();
  }

  async function forgetSignIn() {
    busy = true;
    leaving = true;
    try {
      if ((await removeSignIn(deleteSignIn)) === 'signInAgain') {
        leaving = false;
        stale = true;
        return await show('signInLeft');
      }
      clearPanelStorage();
      clearAccount();
      await show('done');
    } catch (error) {
      leaving = false;
      problem = authMessage(error);
      await show('signInLeft');
    } finally {
      busy = false;
    }
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    proceed(methods.password ? 'password' : 'google');
  }
</script>

<svelte:head>
  <title>{t.headTitle} · SlideZap</title>
</svelte:head>

<PanelTop />

{#snippet confirmation(action: string, google: string)}
  <form onsubmit={submit} novalidate>
    {#if phase === 'ready'}
      <Campo
        rotulo={remove.word}
        id="palavra"
        bind:valor={word}
        erro={wrongWord}
        autocomplete="off"
        autocapitalize="characters"
        spellcheck="false"
        required
      />
    {/if}
    {#if stale}
      <p>{remove.proof}</p>
      {#if methods.password}
        <Campo
          rotulo={remove.password}
          id="senha"
          type="password"
          bind:valor={password}
          erro={missingPassword}
          autocomplete="current-password"
          required
        />
      {/if}
    {/if}
    {#if problem}
      <Aviso tipo="erro">{problem}</Aviso>
    {/if}
    {#if !stale || methods.password}
      <Botao type="submit" disabled={busy}>{busy ? panel().loading : action}</Botao>
    {/if}
    {#if stale && methods.google}
      <Botao variante="claro" class="google" disabled={busy} onclick={() => proceed('google')}>
        {google}
      </Botao>
    {/if}
  </form>
{/snippet}

<main>
  <Bloco cor="violeta" class="titulo-conta">
    <h1 bind:this={heading} tabindex="-1">{titles[phase] ?? t.title}</h1>
  </Bloco>

  {#if phase === 'loading' || phase === 'signedOut'}
    <Bloco>
      <p role="status">{panel().loading}</p>
    </Bloco>
  {:else if phase === 'error'}
    <Bloco class="dados">
      <Aviso tipo="erro">{errorMessage(failure)}</Aviso>
      <Botao onclick={() => (uid ? load(uid) : location.reload())}>{panel().retry}</Botao>
    </Bloco>
  {:else if phase === 'deleting'}
    <Bloco class="dados">
      <progress aria-label={remove.working}></progress>
      <p role="status">{remove.part(part)}</p>
    </Bloco>
  {:else if phase === 'done'}
    <Bloco class="dados">
      <p role="status">{remove.doneBody}</p>
      <!-- A full load: the site has its own content policy. -->
      <Botao href={PAGES.home[locale.current]} data-sveltekit-reload>{remove.home}</Botao>
    </Bloco>
  {:else if phase === 'resume'}
    <Bloco class="dados">
      <p>{remove.resumeBody}</p>
      {@render confirmation(remove.resume, remove.google)}
    </Bloco>
  {:else if phase === 'signInLeft'}
    <Bloco class="dados">
      <p>{remove.signInBody}</p>
      {@render confirmation(remove.signInAction, remove.signInGoogle)}
    </Bloco>
  {:else if session.user && me}
    <Bloco class="dados">
      {#if me.status === 'blocked'}
        <Aviso>{t.blocked}</Aviso>
      {:else if me.status === 'waitlist'}
        <Aviso>{t.waitlist}</Aviso>
      {/if}
      <dl>
        <dt>{t.name}</dt>
        <dd>{session.user.name ?? '—'}</dd>
        <dt>{t.email}</dt>
        <dd>{session.user.email}</dd>
      </dl>
      <p><b>{me.emailVerified ? t.confirmed : t.unconfirmed}</b></p>
      {#if !me.emailVerified}
        <!-- eslint-disable svelte/no-navigation-without-resolve -- the path is resolved -->
        <Botao href="{resolve('/entrar')}?modo=confirmar&next={encodeURIComponent('/app/conta')}">
          {t.confirm}
        </Botao>
        <!-- eslint-enable svelte/no-navigation-without-resolve -->
      {/if}
    </Bloco>
    {#if me.status === 'active'}
      <Bloco cor="lilas" elemento="section" class="dados">
        <h2>{t.usage}</h2>
        <ul class="uso">
          <li>{t.decks(me.usage.decks, me.limits.decks)}</li>
          <li>{t.rooms(me.usage.roomsToday, me.limits.roomsPerDay)}</li>
          <li>{t.deckSize(Math.round(me.limits.deckBytes / 2 ** 20))}</li>
          <li>{t.audience(me.limits.audience)}</li>
        </ul>
      </Bloco>
    {/if}
    <Bloco class="dados">
      <Botao variante="secundario" onclick={() => signOutAndLeave()}>{panel().nav.signOut}</Botao>
    </Bloco>
    <Bloco cor="lilas" elemento="section" class="dados" aria-labelledby="excluir">
      <h2 id="excluir">{remove.title}</h2>
      <p>{remove.lead}</p>
      <ul class="some">
        <li>{remove.goes.decks}</li>
        <li>{remove.goes.rooms}</li>
        <li>{remove.goes.others}</li>
        <li>{remove.goes.signIn}</li>
      </ul>
      <p>{remove.cached}</p>
      {#if me.status === 'blocked'}
        <p>{remove.blockedKept}</p>
      {/if}
      {@render confirmation(remove.action, remove.google)}
    </Bloco>
  {/if}
</main>

<Rodape />

<style>
  main {
    min-height: 70vh;
  }

  h1 {
    font-size: clamp(44px, 7vw, 92px);
  }

  :global(.bloco.dados) {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
    justify-items: start;
  }

  p,
  .some {
    max-width: 40em;
  }

  .some {
    padding-left: 1.2em;
    list-style: square;
  }

  form {
    display: grid;
    gap: 14px;
    justify-items: start;
    width: 100%;
    max-width: 440px;
  }

  form > :global(.campo),
  form > :global(.aviso) {
    width: 100%;
  }

  /* A light button on a light surface needs its edge. */
  form :global(.botao.google:not(:disabled)) {
    box-shadow: inset 0 0 0 3px var(--tinta);
  }

  progress {
    width: 100%;
    max-width: 440px;
    height: 16px;
    accent-color: var(--destaque);
  }

  dt {
    font-size: 16px;
    font-weight: 700;
  }

  dd {
    margin-bottom: 10px;
    overflow-wrap: anywhere;
  }

  .uso li {
    padding-block: 10px;
    border-bottom: var(--linha) solid var(--leitura-texto);
  }

  .uso {
    width: 100%;
    max-width: 480px;
  }
</style>
