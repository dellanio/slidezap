<script lang="ts">
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { session } from '#lib/auth/session.svelte.ts';
  import { common } from '#lib/i18n/common/index.ts';
  import { panel } from '#lib/i18n/panel/index.ts';
  import { account } from './account.svelte.ts';
  import Topo from '#lib/ui/Topo.svelte';
  import { signOutAndLeave } from './signOut.ts';

  const t = $derived(panel());
  // Blocked and waiting accounts see no panel, but may still delete what there is of them.
  const shut = $derived(account.me !== null && account.me.status !== 'active');
  const shortName = $derived(
    session.user?.name?.trim().split(/\s+/)[0] || session.user?.email.split('@')[0] || '',
  );
</script>

<Topo href={resolve('/app')}>
  {#if session.user}
    <nav aria-label={common().mainMenu}>
      <a href={resolve('/app')} aria-current={page.route.id === '/app' ? 'page' : undefined}>
        {t.nav.presentations}
      </a>
      <a
        class="quem"
        href={resolve('/app/conta')}
        aria-current={page.route.id === '/app/conta' ? 'page' : undefined}
      >
        <span class="visualmente-oculto">{t.nav.account}: </span>{shortName}
      </a>
      {#if shut && page.route.id !== '/app/conta'}
        <a href={resolve('/app/conta')}>{t.nav.deleteAccount}</a>
      {/if}
      <button type="button" onclick={() => signOutAndLeave()}>{t.nav.signOut}</button>
    </nav>
  {/if}
</Topo>

<style>
  nav {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 28px;
  }

  a,
  button {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--papel);
    text-decoration: none;
  }

  a:hover,
  button:hover {
    text-decoration: underline;
    text-underline-offset: 6px;
  }

  .quem {
    font-weight: 700;
    overflow-wrap: anywhere;
  }
</style>
