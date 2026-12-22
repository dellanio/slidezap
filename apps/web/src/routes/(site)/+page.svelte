<script lang="ts">
  import { parseCode, type SignupMode } from '@slidezap/protocol';
  import { onMount } from 'svelte';
  import { APP_ORIGIN } from '$app/env/public';
  import { resolve } from '$app/paths';
  import { common } from '#lib/i18n/common/index.ts';
  import { site } from '#lib/i18n/site/index.ts';
  import { questionsOf, REPOSITORY, speakerLines, stepsOf } from '#lib/site/content.ts';
  import Aparelhos from '#lib/site/home/Aparelhos.svelte';
  import ControleExemplo from '#lib/site/home/ControleExemplo.svelte';
  import Conversa from '#lib/site/home/Conversa.svelte';
  import { entrada } from '#lib/site/home/entrada.ts';
  import Momentos from '#lib/site/home/Momentos.svelte';
  import { publicApi } from '#lib/site/publicApi.ts';
  import Seo from '#lib/site/Seo.svelte';
  import { structuredData } from '#lib/site/structured.ts';
  import Aviso from '#lib/ui/Aviso.svelte';
  import Botao from '#lib/ui/Botao.svelte';
  import Campo from '#lib/ui/Campo.svelte';
  import Topo from '#lib/ui/Topo.svelte';

  const t = $derived(site());
  /** A sentence cut in two where its last words get a colour of their own. */
  const split = (text: string, mark: string) =>
    text.endsWith(mark) ? [text.slice(0, -mark.length), mark] : [text, ''];
  const punch = $derived(split(t.headline.punch, t.headline.mark));
  const pitch = $derived(split(t.pitch, t.pitchMark));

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
    <h1>
      <span class="frase">{t.headline.lead}</span>
      <span class="frase">{punch[0]}<span class="fim">{punch[1]}</span></span>
    </h1>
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
    <Aparelhos />
  </div>

  <section class="virada" {@attach entrada()}>
    <h2>{pitch[0]}<mark>{pitch[1]}</mark></h2>
  </section>

  <Momentos />

  <Conversa />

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
    <div class="celular"><ControleExemplo /></div>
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

  <section class="fecho" aria-labelledby="fecho" {@attach entrada()}>
    <h2 id="fecho">{t.closing.title}</h2>
    <Botao href={createHref}>{t.create}</Botao>
    <p class="marca titulo" aria-hidden="true">{common().brand}</p>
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
    grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
  }

  h1 {
    grid-column: 1 / -1;
    padding: 32px var(--margem) 28px;
    background: var(--violeta);
    color: var(--papel);
    font-size: min(7vw, 131px);
    line-height: 0.92;
  }

  /* One sentence to a line; where it does not fit, the sentence breaks in even lines. */
  .frase {
    display: block;
    text-wrap: balance;
  }

  .fim {
    color: var(--azul);
  }

  .entrada {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 28px;
    padding: 26px var(--margem) 30px;
    background: var(--indigo);
    color: var(--papel);
    --botao-fundo: var(--azul);
    --botao-texto: var(--tinta);
  }

  .chamada {
    max-width: 32em;
    font-size: clamp(20px, 1.7vw, 25px);
    line-height: 1.4;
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

  .convite {
    font-size: 16px;
  }

  /* ---------------------------------------------------------------- the turn */
  .virada {
    padding: clamp(40px, 7vw, 100px) var(--margem);
  }

  .virada h2 {
    font-size: clamp(44px, 8.4vw, 131px);
    line-height: 0.88;
    text-wrap: balance;
  }

  /* A marker drawn over the last words, no taller than the capitals: the line above is close. */
  mark {
    padding-inline: 0.06em;
    background: linear-gradient(var(--azul), var(--azul)) no-repeat 0 52% / 100% 0.86em;
    color: var(--tinta);
    transition: background-size 420ms linear 250ms;
  }

  .virada:global([data-espera]) mark {
    background-size: 0 0.86em;
    transition: none;
  }

  .passos {
    display: grid;
    grid-template-columns: 1fr 1.15fr 1.35fr 0.8fr;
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
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.5fr);
    grid-template-rows: auto 1fr;
    gap: 20px 56px;
    align-items: center;
    padding: 48px var(--margem);
    background: var(--leitura-leve);
  }

  .celular {
    grid-row: 1 / 3;
    justify-self: center;
    width: min(100%, 320px);
  }

  .apresentadores h2,
  .perguntas h2 {
    color: var(--destaque);
    font-size: clamp(44px, 6vw, 72px);
  }

  .apresentadores ul {
    align-self: start;
  }

  .apresentadores li {
    padding-block: 14px;
    font-size: clamp(18px, 1.5vw, 23px);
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

  .fecho {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 28px;
    padding: 48px var(--margem) 0;
    overflow: hidden;
    background: var(--violeta);
    color: var(--papel);
    --botao-fundo: var(--azul);
    --botao-texto: var(--tinta);
  }

  .fecho h2 {
    max-width: 14em;
    font-size: clamp(56px, 8vw, 131px);
    line-height: 0.86;
    text-wrap: balance;
  }

  /* The name rises from the foot of the page and stays cut by it, like a poster too big. */
  .marca {
    align-self: stretch;
    margin: 0 calc(-1 * var(--margem)) -0.16em;
    color: var(--azul);
    font-size: 31.4vw;
    line-height: 0.74;
    text-align: center;
    white-space: nowrap;
    transition: translate 420ms linear 200ms;
  }

  .fecho:global([data-espera]) .marca {
    translate: 0 100%;
    transition: none;
  }

  /* The two devices need the whole width before they get too small to read. */
  @media (max-width: 1000px) {
    .abertura {
      grid-template-columns: minmax(0, 1fr);
    }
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
      font-size: clamp(38px, 11.8vw, 80px);
    }

    .celular {
      width: min(74%, 300px);
      align-self: center;
      order: 1;
      margin-top: 16px;
    }
  }
</style>
