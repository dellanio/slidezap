<script lang="ts">
  import '#lib/styles/fonts-500.css';
  import { onMount, untrack, type Snippet } from 'svelte';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { session, startSession } from '#lib/auth/session.svelte.ts';
  import { ApiError, errorMessage } from '#lib/api/index.ts';
  import { panel } from '#lib/i18n/panel/index.ts';
  import { account, clearAccount, loadAccount } from '#lib/panel/account.svelte.ts';
  import PanelTop from '#lib/panel/PanelTop.svelte';
  import { signOutAndLeave } from '#lib/panel/signOut.ts';
  import Aviso from '#lib/ui/Aviso.svelte';
  import Bloco from '#lib/ui/Bloco.svelte';
  import Botao from '#lib/ui/Botao.svelte';
  import Rodape from '#lib/ui/Rodape.svelte';

  let { children }: { children: Snippet } = $props();
  const t = $derived(panel());
  const uid = $derived(session.user?.uid ?? null);

  let loading = $state(true);
  let failure = $state<unknown>(null);

  const gate = $derived.by(() => {
    if (failure instanceof ApiError && failure.code === 'account_deleting') return 'deleting';
    if (failure !== null) return 'error';
    if (loading || !account.me) return 'loading';
    return account.me.status;
  });

  async function load() {
    loading = true;
    failure = null;
    try {
      await startSession();
      if (session.user) await loadAccount();
    } catch (error) {
      failure = error;
    }
    loading = false;
  }

  onMount(() => {
    startSession().catch((error: unknown) => {
      failure = error;
      loading = false;
    });
  });

  $effect(() => {
    if (!session.ready) return;
    const signedIn = uid;
    untrack(() => {
      if (signedIn) {
        load();
        return;
      }
      clearAccount();
      const next = encodeURIComponent(page.url.pathname + page.url.search);
      // eslint-disable-next-line svelte/no-navigation-without-resolve -- the path is resolved
      goto(`${resolve('/entrar')}?next=${next}`, { replaceState: true });
    });
  });
</script>

<PanelTop />

<main>
  {#if gate === 'active'}
    {@render children()}
  {:else if gate === 'loading'}
    <Bloco>
      <p role="status">{t.loading}</p>
    </Bloco>
  {:else}
    <Bloco cor="violeta" class="porta">
      {#if gate === 'waitlist'}
        <h1>{t.gate.waitlistTitle}</h1>
        <p>{t.gate.waitlistBody}</p>
      {:else if gate === 'blocked'}
        <h1>{t.gate.blockedTitle}</h1>
        <p>{t.gate.blockedBody}</p>
      {:else if gate === 'deleting'}
        <h1>{t.gate.deletingTitle}</h1>
        <p>{errorMessage(failure)}</p>
      {:else}
        <h1>{t.gate.errorTitle}</h1>
        <Aviso tipo="erro">{errorMessage(failure)}</Aviso>
      {/if}
      <div class="acoes">
        {#if gate === 'error'}
          <Botao onclick={load}>{t.retry}</Botao>
        {:else if gate === 'waitlist'}
          <Botao onclick={load}>{t.gate.checkAgain}</Botao>
        {/if}
        <Botao variante="claro" onclick={() => signOutAndLeave()}>{t.nav.signOut}</Botao>
      </div>
    </Bloco>
  {/if}
</main>

<Rodape />

<style>
  main {
    min-height: 70vh;
  }

  :global(.bloco.porta) {
    display: grid;
    gap: 20px;
    justify-items: start;
    padding-block: 48px;
  }

  h1 {
    font-size: clamp(44px, 7vw, 92px);
  }

  p {
    max-width: 40em;
  }

  .acoes {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
  }
</style>
