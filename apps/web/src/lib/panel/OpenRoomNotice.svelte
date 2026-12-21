<!-- Why a room did not open, and what to do about it. -->
<script lang="ts">
  import { resolve } from '$app/paths';
  import { session } from '#lib/auth/session.svelte.ts';
  import { errorMessage } from '#lib/api/index.ts';
  import { panel } from '#lib/i18n/panel/index.ts';
  import Aviso from '#lib/ui/Aviso.svelte';
  import Botao from '#lib/ui/Botao.svelte';
  import Dialogo from '#lib/ui/Dialogo.svelte';
  import ConfirmEmail from './ConfirmEmail.svelte';
  import type { OpenRoomResult } from './openRoom.ts';

  interface Props {
    result: OpenRoomResult | null;
    liveRoomId: string | null;
    onclose: () => void;
    /** The e-mail was confirmed: the room can be opened now. */
    onconfirmed: () => void;
  }

  let { result, liveRoomId, onclose, onconfirmed }: Props = $props();
  const t = $derived(panel().openRoom);
  const open = $derived(result !== null && result.kind !== 'opened');

  const message = $derived.by(() => {
    if (!result || result.kind === 'opened' || result.kind === 'email') return '';
    if (result.kind === 'failed') return errorMessage(result.error);
    return t[result.kind];
  });
  const title = $derived(result?.kind === 'email' ? t.confirmEmail : panel().dashboard.openRoom);
</script>

{#if open}
  <Dialogo titulo={title} bind:aberto={() => open, (value) => void (value || onclose())}>
    {#if result?.kind === 'email'}
      <p class="texto">{t.confirmEmailBody(session.user?.email ?? '')}</p>
      <ConfirmEmail {onconfirmed} />
    {:else}
      <Aviso tipo="info">{message}</Aviso>
    {/if}
    {#snippet acoes()}
      {#if result?.kind === 'alreadyLive' && liveRoomId}
        <Botao href={resolve('/app/s/[id]', { id: liveRoomId })}>{t.goToLive}</Botao>
      {/if}
    {/snippet}
  </Dialogo>
{/if}

<style>
  .texto {
    margin-bottom: 16px;
    overflow-wrap: anywhere;
  }
</style>
