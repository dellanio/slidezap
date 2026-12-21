<script lang="ts">
  import { parseCode } from '@slidezap/protocol';
  import { resolve } from '$app/paths';
  import { common } from '#lib/i18n/common/index.ts';
  import { site } from '#lib/i18n/site/index.ts';
  import Aviso from '#lib/ui/Aviso.svelte';
  import Botao from '#lib/ui/Botao.svelte';
  import Campo from '#lib/ui/Campo.svelte';
  import Icone from '#lib/ui/Icone.svelte';
  import Slide from '#lib/ui/Slide.svelte';
  import Topo from '#lib/ui/Topo.svelte';

  const t = $derived(site());
  const steps = $derived([t.steps.upload, t.steps.open, t.steps.control]);

  let code = $state('');
  let submitted = $state(false);
  const parsed = $derived(parseCode(code));
  // A look-alike is reported as soon as it is typed; a short code only on submit.
  const problem = $derived.by(() => {
    if (parsed.ok || (parsed.reason === 'length' && !submitted)) return null;
    if (parsed.reason === 'ambiguous') return t.codeAmbiguous;
    return parsed.reason === 'invalid' ? t.codeInvalid : t.codeLength;
  });

  function join(event: SubmitEvent) {
    event.preventDefault();
    submitted = true;
    // The audience page is a document of its own, outside the router.
    if (parsed.ok) location.assign(`/j/${parsed.code}`);
  }
</script>

<svelte:head>
  <title>{t.headTitle}</title>
</svelte:head>

<Topo href={resolve('/(site)')}>
  <nav class="menu" aria-label={common().mainMenu}>
    <a href="#passos">{t.howItWorks}</a>
    <a href={resolve('/(site)/privacidade')}>{common().privacy}</a>
    <Botao href={resolve('/entrar')}>{t.signIn}</Botao>
  </nav>
</Topo>

<main>
  <div class="abertura">
    <h1>{t.headline}</h1>
    <div class="entrada">
      <p class="chamada">{t.lead}</p>
      <div class="acoes">
        <Botao href={resolve('/entrar')}>{t.create}</Botao>
        <form onsubmit={join} novalidate>
          <Campo
            rotulo={t.codeLabel}
            bind:valor={code}
            class="codigo"
            placeholder="K7QM"
            autocomplete="off"
            autocapitalize="characters"
            spellcheck="false"
            maxlength={4}
            aria-invalid={problem ? 'true' : undefined}
            aria-describedby={problem ? 'code-problem' : undefined}
          />
          <Botao type="submit" variante="secundario">{t.codeSubmit}</Botao>
        </form>
        <div class="problema" id="code-problem">
          {#if problem}
            <Aviso tipo="erro">{problem}</Aviso>
          {/if}
        </div>
      </div>
    </div>
    <div class="cena" aria-hidden="true">
      <div class="telao">
        <Slide numero={7} titulo={t.exampleSlideTitle} />
      </div>
      <div class="fone">
        <Slide numero={7} titulo={t.exampleSlideTitle} />
        <span class="icones">
          <Icone nome="palma" />
          <Icone nome="coracao" />
          <Icone nome="lampada" />
        </span>
      </div>
    </div>
  </div>

  <ol class="passos" id="passos">
    {#each steps as step (step.title)}
      <li>
        <h2>{step.title}</h2>
        <p>{step.text}</p>
      </li>
    {/each}
    <li class="gratis">{t.free}</li>
  </ol>
</main>

<style>
  .menu {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 28px;
  }

  .menu a:not(:global(.botao)) {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    text-decoration: none;
  }

  .abertura {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  h1 {
    grid-column: 1 / -1;
    padding: 24px var(--margem) 20px;
    background: var(--violeta);
    color: var(--papel);
    font-size: min(10.2vw, 131px);
    line-height: 0.82;
    text-wrap: balance;
  }

  .entrada {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 24px;
    padding: 26px var(--margem) 30px;
    background: var(--indigo);
    color: var(--papel);
    --botao-fundo: var(--azul);
    --botao-texto: var(--tinta);
  }

  .chamada {
    font-size: 21px;
    line-height: 1.35;
  }

  .acoes {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 16px 24px;
  }

  form {
    display: flex;
    align-items: flex-end;
  }

  form :global(.codigo) {
    width: 110px;
  }

  form :global(.codigo input) {
    box-shadow: none;
    text-transform: uppercase;
  }

  form :global(.codigo input:focus-visible) {
    box-shadow: 0 0 0 3px var(--papel);
  }

  form :global(.codigo label) {
    white-space: nowrap;
  }

  .problema {
    flex-basis: 100%;
  }

  .problema:empty {
    display: none;
  }

  .cena {
    position: relative;
    min-height: 290px;
    background: var(--azul);
  }

  .telao {
    position: absolute;
    right: var(--margem);
    bottom: 0;
    width: 78%;
  }

  /* Keeps the sample title clear of the phone drawn over the slide. */
  .telao :global(figcaption) {
    padding-left: 22%;
  }

  .fone {
    position: absolute;
    bottom: 0;
    left: 34px;
    width: 158px;
    padding: 12px 8px;
    background: var(--tinta);
  }

  .icones {
    display: flex;
    justify-content: space-around;
    padding-top: 12px;
    color: var(--azul);
  }

  .passos {
    display: grid;
    grid-template-columns: 1fr 1fr 1.35fr 0.8fr;
    background: var(--tinta);
    color: var(--papel);
  }

  .passos li {
    padding: 22px 20px 24px var(--margem);
  }

  .passos h2 {
    color: var(--azul);
    font-size: 44px;
  }

  .passos p {
    margin-top: 4px;
  }

  .passos .gratis {
    display: flex;
    align-items: center;
    background: var(--papel);
    color: var(--tinta);
    font-weight: 700;
  }

  @media (max-width: 760px) {
    .abertura,
    .passos {
      display: flex;
      flex-direction: column;
    }

    h1 {
      font-size: clamp(42px, 15.4vw, 64px);
    }

    .telao {
      width: 58%;
    }
  }
</style>
