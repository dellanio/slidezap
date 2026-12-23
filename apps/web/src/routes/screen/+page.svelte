<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { parseCode, type ErrorCode } from '@slidezap/protocol';
  import { errors } from '#lib/i18n/errors/index.ts';
  import { screen } from '#lib/i18n/screen/index.ts';
  import { keepScreen } from '#lib/offline/register.ts';
  import { takeRefusal } from '#lib/stage/notice.ts';
  import { pair } from '#lib/stage/pair.ts';
  import { lastTheme } from '#lib/stage/theme.ts';
  import {
    formatPin,
    pinCaret,
    PIN_LENGTH,
    pinDigits,
    typedCode,
    typingProblem,
  } from '#lib/stage/pin.ts';
  import Aviso from '#lib/ui/Aviso.svelte';
  import Bloco from '#lib/ui/Bloco.svelte';
  import Botao from '#lib/ui/Botao.svelte';
  import Campo from '#lib/ui/Campo.svelte';
  import Rodape from '#lib/ui/Rodape.svelte';
  import Topo from '#lib/ui/Topo.svelte';

  const t = $derived(screen());
  /** The theme this computer last showed: a dark room stays dark between pairings. */
  const theme = lastTheme();

  let code = $state('');
  let pin = $state('');
  let refused = $state(false);
  let busy = $state(false);
  let submitted = $state(false);
  let failure = $state<ErrorCode | 'network' | null>(null);

  onMount(() => {
    // Stored before the talk starts, for a reload without network.
    void keepScreen();
    code = typedCode(page.url.searchParams.get('c') ?? '');
    refused = takeRefusal(code);
    void tick().then(() => document.getElementById(code ? 'pin' : 'codigo')?.focus());
  });

  const parsed = $derived(parseCode(code));
  const codeError = $derived.by(() => {
    const typing = typingProblem(code);
    if (typing === 'ambiguous') return t.codeAmbiguous;
    if (typing === 'invalid') return t.codeInvalid;
    return submitted && !parsed.ok ? t.codeLength : undefined;
  });
  const pinError = $derived(
    submitted && pinDigits(pin).length !== PIN_LENGTH ? t.pinLength : undefined,
  );
  const failureText = $derived.by(() => {
    if (failure === null) return null;
    if (failure === 'network') return t.offline;
    if (failure === 'not_found') return t.notFound;
    if (failure === 'gone') return t.gone;
    return errors()[failure];
  });

  function typeCode(event: Event & { currentTarget: HTMLInputElement }) {
    code = typedCode(event.currentTarget.value);
    event.currentTarget.value = code;
    failure = null;
  }

  function typePin(event: Event & { currentTarget: HTMLInputElement }) {
    const input = event.currentTarget;
    const caret = pinCaret(input.value, input.selectionStart ?? input.value.length);
    pin = formatPin(input.value);
    input.value = pin;
    input.setSelectionRange(caret, caret);
    failure = null;
  }

  async function open(event: SubmitEvent) {
    event.preventDefault();
    submitted = true;
    failure = null;
    if (busy || !parsed.ok || pinDigits(pin).length !== PIN_LENGTH) return;
    busy = true;
    const result = await pair({ code: parsed.code, kind: 'screen', secret: pinDigits(pin) });
    if (result.ok) {
      await goto(resolve('/screen/[code]', { code: parsed.code }));
    } else {
      failure = result.error;
    }
    busy = false;
  }
</script>

<svelte:head>
  <title>{t.pairTitle} · SlideZap</title>
</svelte:head>

<div class="pareamento" data-theme={theme}>
  <Topo />
  <main>
    <Bloco cor="violeta">
      <h1>{t.pairTitle}</h1>
      <p class="chamada">{t.pairLead}</p>
    </Bloco>
    {#if refused}
      <Aviso tipo="erro">{t.noAccess}</Aviso>
    {/if}
    <form onsubmit={open} novalidate>
      <Campo
        id="codigo"
        class="curto"
        rotulo={t.codeLabel}
        dica={t.codeHint}
        erro={codeError}
        valor={code}
        oninput={typeCode}
        autocomplete="off"
        autocapitalize="characters"
        spellcheck="false"
      />
      <Campo
        id="pin"
        class="curto"
        rotulo={t.pinLabel}
        dica={t.pinHint}
        erro={pinError}
        valor={pin}
        oninput={typePin}
        inputmode="numeric"
        autocomplete="one-time-code"
        placeholder="000 000"
      />
      <Botao type="submit" disabled={busy}>{busy ? t.submitting : t.submit}</Botao>
    </form>
    {#if failureText}
      <Aviso tipo="erro">{failureText}</Aviso>
    {/if}
  </main>
</div>

<Rodape />

<style>
  .pareamento {
    min-height: 100dvh;
  }

  .chamada {
    max-width: 40ch;
    margin-top: 12px;
    font-weight: 500;
  }

  form {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 20px;
    padding: var(--margem);
  }

  form :global(.curto) {
    width: min(100%, 260px);
  }

  form :global(input) {
    font-size: 28px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  /* Level with the fields, under their labels. */
  form :global(.botao) {
    margin-top: 26px;
  }
</style>
