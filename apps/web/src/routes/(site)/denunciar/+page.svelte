<script lang="ts">
  import { LIMITS, parseCode, type FlagReason } from '@slidezap/protocol';
  import { tick } from 'svelte';
  import { page } from '$app/state';
  import { locale } from '#lib/i18n/locale.svelte.ts';
  import { site } from '#lib/i18n/site/index.ts';
  import { PAGES } from '#lib/site/addresses.ts';
  import { publicApi } from '#lib/site/publicApi.ts';
  import { sendReport, type ReportOutcome } from '#lib/site/report.ts';
  import Aviso from '#lib/ui/Aviso.svelte';
  import Botao from '#lib/ui/Botao.svelte';
  import Campo from '#lib/ui/Campo.svelte';
  import Topo from '#lib/ui/Topo.svelte';

  const REASONS: readonly FlagReason[] = ['phishing', 'offensive', 'copyright', 'other'];

  const t = $derived(site().report);

  let code = $state(page.url.searchParams.get('c') ?? '');
  let reason = $state<FlagReason | null>(null);
  let details = $state('');
  let checked = $state(false);
  let sending = $state(false);
  let outcome = $state<ReportOutcome | null>(null);
  let done = $state<HTMLElement>();

  const parsed = $derived(parseCode(code));
  const codeProblem = $derived.by(() => {
    if (parsed.ok || (parsed.reason === 'length' && !checked)) return undefined;
    if (parsed.reason === 'ambiguous') return site().codeAmbiguous;
    return parsed.reason === 'invalid' ? site().codeInvalid : site().codeLength;
  });

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (sending) return;
    const form = event.currentTarget as HTMLFormElement;
    checked = true;
    outcome = null;
    if (!parsed.ok || !reason) {
      await tick();
      form
        .querySelector<HTMLElement>(parsed.ok ? 'input[name="motivo"]' : 'input[name="codigo"]')
        ?.focus();
      return;
    }
    sending = true;
    outcome = await sendReport(publicApi, parsed.code, {
      reason,
      ...(details.trim() ? { details: details.trim() } : {}),
    });
    sending = false;
    if (outcome === 'sent') {
      await tick();
      done?.focus();
    }
  }
</script>

<svelte:head>
  <title>{t.title} · SlideZap</title>
  <meta name="description" content={t.description} />
</svelte:head>

<Topo />

<main>
  <div class="abertura">
    {#if outcome === 'sent'}
      <h1 bind:this={done} tabindex="-1">{t.sentTitle}</h1>
      <p role="status">{t.sentBody}</p>
    {:else}
      <h1>{t.title}</h1>
      <p>{t.lead}</p>
    {/if}
  </div>

  {#if outcome === 'sent'}
    <div class="corpo">
      <Botao href={PAGES.home[locale.current]}>{t.home}</Botao>
    </div>
  {:else}
    <form class="corpo" onsubmit={submit} novalidate>
      <Campo
        rotulo={t.code}
        name="codigo"
        class="codigo"
        bind:valor={code}
        erro={codeProblem}
        autocomplete="off"
        autocapitalize="characters"
        spellcheck="false"
        maxlength={4}
        required
      />

      <fieldset aria-describedby={checked && !reason ? 'motivo-erro' : undefined}>
        <legend>{t.reason}</legend>
        {#each REASONS as option (option)}
          <label class="motivo">
            <input type="radio" name="motivo" value={option} bind:group={reason} required />
            {t.reasons[option]}
          </label>
        {/each}
        {#if checked && !reason}
          <p class="falta" id="motivo-erro" role="alert">{t.missingReason}</p>
        {/if}
      </fieldset>

      <div>
        <label class="rotulo" for="detalhes">{t.details}</label>
        <textarea
          id="detalhes"
          rows="5"
          maxlength={LIMITS.flagDetails}
          aria-describedby="detalhes-dica detalhes-conta"
          bind:value={details}></textarea>
        <p class="dica" id="detalhes-dica">{t.detailsHint}</p>
        <p class="dica" id="detalhes-conta">{t.count(details.length, LIMITS.flagDetails)}</p>
      </div>

      {#if outcome}
        <Aviso tipo="erro">{t[outcome]}</Aviso>
      {/if}

      <Botao type="submit" disabled={sending}>{sending ? t.sending : t.send}</Botao>
    </form>
  {/if}
</main>

<style>
  main {
    min-height: 70vh;
  }

  .abertura {
    display: grid;
    gap: 16px;
    padding: 28px var(--margem);
    background: var(--violeta);
    color: var(--papel);
  }

  h1 {
    font-size: clamp(44px, 8vw, 104px);
  }

  .abertura p {
    max-width: 36em;
  }

  .corpo {
    display: grid;
    justify-items: start;
    gap: 24px;
    max-width: 720px;
    padding: 32px var(--margem) 48px;
  }

  .corpo > div,
  .corpo > :global(.aviso),
  fieldset {
    width: 100%;
  }

  .corpo :global(.codigo) {
    width: min(240px, 100%);
  }

  .corpo :global(.codigo input) {
    text-transform: uppercase;
  }

  fieldset {
    margin: 0;
    padding: 0;
    border: 0;
  }

  legend,
  .rotulo {
    display: block;
    margin-bottom: 4px;
    padding: 0;
    font-size: 16px;
    font-weight: 700;
  }

  .motivo {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 44px;
  }

  .motivo input {
    flex: none;
    width: 22px;
    height: 22px;
    margin: 0;
    accent-color: var(--destaque);
  }

  textarea {
    width: 100%;
    padding: 12px 14px;
    border: 0;
    background: var(--papel);
    color: var(--tinta);
    box-shadow: inset 0 0 0 3px var(--tinta);
    resize: vertical;
  }

  textarea:focus-visible {
    box-shadow:
      inset 0 0 0 3px var(--tinta),
      0 0 0 3px var(--papel);
  }

  .dica,
  .falta {
    margin-top: 6px;
    font-size: 16px;
  }

  .falta {
    font-weight: 700;
  }
</style>
