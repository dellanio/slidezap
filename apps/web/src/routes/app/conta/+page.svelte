<script lang="ts">
  import { resolve } from '$app/paths';
  import { session } from '#lib/auth/session.svelte.ts';
  import { panel } from '#lib/i18n/panel/index.ts';
  import { account } from '#lib/panel/account.svelte.ts';
  import { signOutAndLeave } from '#lib/panel/signOut.ts';
  import Bloco from '#lib/ui/Bloco.svelte';
  import Botao from '#lib/ui/Botao.svelte';

  const t = $derived(panel().account);
  const me = $derived(account.me);
</script>

<svelte:head>
  <title>{t.headTitle} · SlideZap</title>
</svelte:head>

<Bloco cor="violeta">
  <h1>{t.title}</h1>
</Bloco>

{#if session.user && me}
  <Bloco class="dados">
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
  <Bloco cor="lilas" elemento="section" class="dados">
    <h2>{t.usage}</h2>
    <ul>
      <li>{t.decks(me.usage.decks, me.limits.decks)}</li>
      <li>{t.rooms(me.usage.roomsToday, me.limits.roomsPerDay)}</li>
      <li>{t.deckSize(Math.round(me.limits.deckBytes / 2 ** 20))}</li>
      <li>{t.audience(me.limits.audience)}</li>
    </ul>
  </Bloco>
  <Bloco class="dados">
    <Botao variante="secundario" onclick={() => signOutAndLeave()}>{panel().nav.signOut}</Botao>
  </Bloco>
{/if}

<style>
  h1 {
    font-size: clamp(44px, 7vw, 92px);
  }

  :global(.bloco.dados) {
    display: grid;
    gap: 16px;
    justify-items: start;
  }

  dt {
    font-size: 16px;
    font-weight: 700;
  }

  dd {
    margin-bottom: 10px;
    overflow-wrap: anywhere;
  }

  li {
    padding-block: 10px;
    border-bottom: var(--linha) solid var(--leitura-texto);
  }

  ul {
    width: 100%;
    max-width: 480px;
  }
</style>
