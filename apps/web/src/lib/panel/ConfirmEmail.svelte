<!-- "I confirmed it" and "send again" for an e-mail still to be confirmed. -->
<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import { readSentAt, secondsLeft, storeSentAt } from '#lib/auth/cooldown.ts';
  import { authProblem } from '#lib/auth/problems.ts';
  import { refreshVerification, resendVerification } from '#lib/auth/session.svelte.ts';
  import { locale } from '#lib/i18n/locale.svelte.ts';
  import { panel } from '#lib/i18n/panel/index.ts';
  import Aviso from '#lib/ui/Aviso.svelte';
  import Botao from '#lib/ui/Botao.svelte';

  interface Props {
    onconfirmed: () => void;
    children?: Snippet;
  }

  let { onconfirmed, children }: Props = $props();
  const t = $derived(panel().auth);

  let now = $state(Date.now());
  let sentAt = $state(readSentAt());
  let busy = $state(false);
  let notice = $state<'notYet' | 'resent' | null>(null);
  let failure = $state<ReturnType<typeof authProblem> | null>(null);
  const wait = $derived(secondsLeft(sentAt, now));

  onMount(() => {
    const timer = setInterval(() => (now = Date.now()), 1000);
    return () => clearInterval(timer);
  });

  async function run(action: () => Promise<void>) {
    busy = true;
    notice = null;
    failure = null;
    try {
      await action();
    } catch (error) {
      failure = authProblem(error);
    }
    busy = false;
  }

  const check = () =>
    run(async () => {
      if (await refreshVerification()) onconfirmed();
      else notice = 'notYet';
    });

  const resend = () =>
    run(async () => {
      await resendVerification(locale.current);
      sentAt = now = Date.now();
      storeSentAt(sentAt);
      notice = 'resent';
    });
</script>

<div class="confirmar">
  <div class="acoes">
    <Botao disabled={busy} onclick={check}>{busy ? t.checking : t.verifyDone}</Botao>
    <Botao variante="claro" class="reenviar" disabled={busy || wait > 0} onclick={resend}>
      {wait > 0 ? t.resendIn(wait) : t.resend}
    </Botao>
  </div>
  {#if failure}
    <Aviso tipo="erro">{t.problems[failure === 'otherMethod' ? 'unknown' : failure]}</Aviso>
  {:else if notice}
    <Aviso tipo={notice === 'resent' ? 'sucesso' : 'info'}>
      {notice === 'resent' ? t.resent : t.notYet}
    </Aviso>
  {/if}
  {@render children?.()}
</div>

<style>
  .confirmar {
    display: grid;
    gap: 16px;
  }

  .acoes {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
  }

  /* A light button on a light surface needs its edge. */
  .confirmar :global(.botao.reenviar:not(:disabled)) {
    box-shadow: inset 0 0 0 3px var(--tinta);
  }
</style>
