<!-- A group chat with the link of the room. It copies the look of no app: only blocks and words. -->
<script lang="ts">
  import { APP_ORIGIN } from '$app/env/public';
  import { common } from '#lib/i18n/common/index.ts';
  import { site } from '#lib/i18n/site/index.ts';
  import Illustration from '../Illustration.svelte';
  import { entrada } from './entrada.ts';

  const t = $derived(site());
  const address = `${APP_ORIGIN.replace(/^https?:\/\//, '')}/j/K7QM`;
</script>

<section aria-labelledby="zap" {@attach entrada()}>
  <div class="texto">
    <h2 id="zap">{t.zap.title}</h2>
    <p>{t.zap.text}</p>
  </div>
  <div class="conversa" aria-hidden="true">
    <p class="grupo">{t.zap.group}</p>
    <div class="minha" style:--ordem="0">
      <p>{t.zap.message}</p>
      <div class="cartao">
        <Illustration lines={t.example.lines} caption={t.example.caption} label={t.example.title} />
        <p>
          <b>{t.example.deck}</b>
          <span>{common().live} · {address}</span>
        </p>
      </div>
    </div>
    {#each t.zap.replies as reply, index (reply)}
      <p class="resposta" style:--ordem={index + 1}>{reply}</p>
    {/each}
  </div>
</section>

<style>
  section {
    display: grid;
    grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
    gap: 32px;
    background: var(--azul);
    color: var(--tinta);
  }

  .texto {
    align-self: center;
    padding: 48px 0 48px var(--margem);
  }

  h2 {
    font-size: clamp(76px, 13vw, 210px);
    line-height: 0.8;
  }

  .texto p {
    max-width: 30em;
    margin-top: 24px;
    font-size: 21px;
    line-height: 1.4;
  }

  .conversa {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 12px;
    padding-block: 36px;
    padding-inline: max(28px, calc((100% - 580px) / 2));
    overflow: hidden;
    background: var(--indigo);
    color: var(--papel);
  }

  .grupo {
    font-weight: 700;
  }

  .minha,
  .resposta {
    clip-path: inset(0);
    transition:
      clip-path 200ms linear calc(150ms + var(--ordem) * 420ms),
      translate 200ms linear calc(150ms + var(--ordem) * 420ms);
  }

  .minha {
    align-self: flex-end;
    width: min(400px, 92%);
    padding: 12px;
    background: var(--papel);
    color: var(--tinta);
  }

  .cartao {
    margin-top: 10px;
    background: var(--lilas);
  }

  .cartao p {
    padding: 10px 12px 12px;
    line-height: 1.25;
    overflow-wrap: anywhere;
  }

  .cartao span {
    display: block;
    margin-top: 2px;
    font-size: 16px;
  }

  .resposta {
    align-self: flex-start;
    max-width: 80%;
    padding: 10px 14px;
    background: var(--violeta);
    font-weight: 700;
  }

  /* Messages come up from below, as in any chat. */
  section:global([data-espera]) :is(.minha, .resposta) {
    clip-path: inset(0 0 100% 0);
    translate: 0 60px;
    transition: none;
  }

  @media (max-width: 760px) {
    section {
      grid-template-columns: minmax(0, 1fr);
      gap: 0;
    }

    .texto {
      padding: 32px var(--margem);
    }

    h2 {
      font-size: clamp(76px, 25vw, 150px);
    }

    .conversa {
      padding: 24px var(--margem) 28px;
    }
  }
</style>
