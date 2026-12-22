<script lang="ts">
  import { parseCode, type SignupMode } from '@slidezap/protocol';
  import { onMount } from 'svelte';
  import { APP_ORIGIN } from '$app/env/public';
  import { resolve } from '$app/paths';
  import { common } from '#lib/i18n/common/index.ts';
  import { site } from '#lib/i18n/site/index.ts';
  import { questionsOf, REPOSITORY, speakerLines, stepsOf } from '#lib/site/content.ts';
  import Illustration from '#lib/site/Illustration.svelte';
  import { publicApi } from '#lib/site/publicApi.ts';
  import Seo from '#lib/site/Seo.svelte';
  import { structuredData } from '#lib/site/structured.ts';
  import Aviso from '#lib/ui/Aviso.svelte';
  import Botao from '#lib/ui/Botao.svelte';
  import Campo from '#lib/ui/Campo.svelte';
  import Icone from '#lib/ui/Icone.svelte';
  import Topo from '#lib/ui/Topo.svelte';

  /** The slide the picture pretends to be on. */
  const EXAMPLE_SLIDE = 7;

  const t = $derived(site());
  const example = $derived(`${common().slide(EXAMPLE_SLIDE)}: ${t.example.title}`);

  // Unknown until the server answers: the page then reads as it was built.
  let signup = $state<SignupMode | null>(null);
  onMount(() => {
    publicApi.config().then(
      (config) => (signup = config.signupMode),
      () => {},
    );
  });
  const createHref = $derived(
    signup === 'open' ? `${resolve('/entrar')}?modo=criar` : resolve('/entrar'),
  );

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

<Seo
  title={t.headTitle}
  description={t.description}
  origin={APP_ORIGIN}
  path="/"
  markdown="/index.md"
  data={structuredData(APP_ORIGIN, t)}
/>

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
        <Botao href={createHref}>{t.create}</Botao>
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
      {#if signup === 'invite'}
        <p class="convite">{t.inviteOnly}</p>
      {/if}
    </div>
    <div class="cena" aria-hidden="true">
      <div class="telao">
        <Illustration lines={t.example.lines} caption={t.example.caption} label={example} />
      </div>
      <div class="fone">
        <Illustration lines={t.example.lines} caption={t.example.caption} label={example} />
        <p>
          {common().slide(EXAMPLE_SLIDE)}
          <b>{t.example.title}</b>
        </p>
        <span class="icones">
          <Icone nome="palma" />
          <Icone nome="coracao" />
          <Icone nome="lampada" />
        </span>
      </div>
    </div>
  </div>

  <ol class="passos" id="passos">
    {#each stepsOf(t) as step (step.title)}
      <li>
        <h2>{step.title}</h2>
        <p>{step.text}</p>
      </li>
    {/each}
    <li class="gratis">
      <p>{t.free}</p>
      <a href={REPOSITORY} rel="external">{t.openSource}</a>
    </li>
  </ol>

  <section class="apresentadores" aria-labelledby="apresentadores">
    <h2 id="apresentadores">{t.speakers.title}</h2>
    <ul>
      {#each speakerLines(t) as line (line)}
        <li>{line}</li>
      {/each}
    </ul>
  </section>

  <section class="perguntas" aria-labelledby="perguntas">
    <h2 id="perguntas">{t.questions.title}</h2>
    <div class="respostas">
      {#each questionsOf(t) as item (item.question)}
        <div>
          <h3>{item.question}</h3>
          <p>{item.answer}</p>
        </div>
      {/each}
    </div>
  </section>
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
    padding: 24px var(--margem) 28px;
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
    width: 92px;
  }

  form :global(.codigo input) {
    box-shadow: none;
    text-transform: uppercase;
  }

  form :global(.codigo input:focus-visible) {
    box-shadow: 0 0 0 3px var(--papel);
  }

  /* The label is wider than the field: its box follows the words. */
  form :global(.codigo label) {
    width: max-content;
  }

  .problema {
    flex-basis: 100%;
  }

  .problema:empty {
    display: none;
  }

  .cena {
    position: relative;
    min-height: 306px;
    background: var(--azul);
  }

  .telao {
    position: absolute;
    right: var(--margem);
    bottom: 0;
    width: 78%;
  }

  .fone {
    position: absolute;
    bottom: 0;
    left: 34px;
    width: 158px;
    padding: 12px 8px;
    background: var(--tinta);
    color: var(--papel);
  }

  .fone p {
    padding: 8px 4px 6px;
    font-size: 15px;
    line-height: 1.2;
  }

  .fone b {
    display: block;
  }

  .convite {
    font-size: 16px;
  }

  .icones {
    display: flex;
    justify-content: space-around;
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
    flex-direction: column;
    justify-content: center;
    align-items: flex-start;
    padding-left: 28px;
    background: var(--papel);
    color: var(--tinta);
    font-weight: 700;
  }

  .gratis a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
  }

  .apresentadores {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 16px 40px;
    padding: 32px var(--margem) 36px;
    background: var(--leitura-leve);
  }

  .apresentadores h2,
  .perguntas h2 {
    color: var(--destaque);
    font-size: clamp(44px, 6vw, 72px);
  }

  .apresentadores li {
    padding-block: 10px;
    border-bottom: var(--linha) solid var(--leitura-texto);
  }

  .perguntas {
    display: grid;
    gap: 20px;
    padding: 32px var(--margem) 44px;
  }

  .respostas {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 28px 40px;
  }

  .respostas h3 {
    font-size: 21px;
    font-weight: 700;
    line-height: 1.25;
  }

  .respostas p {
    max-width: 36em;
    margin-top: 6px;
  }

  @media (max-width: 760px) {
    .abertura,
    .passos,
    .apresentadores,
    .respostas {
      display: flex;
      flex-direction: column;
    }

    h1 {
      font-size: clamp(42px, 15.4vw, 64px);
    }

    /* As wide as on a computer, and in from the edge so that the phone covers the words. */
    .telao {
      right: 40px;
    }
  }
</style>
