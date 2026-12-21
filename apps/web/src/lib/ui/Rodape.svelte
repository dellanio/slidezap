<script lang="ts">
  import { common } from '#lib/i18n/common/index.ts';
  import { LOCALES } from '#lib/i18n/detect.ts';
  import { locale, setLocale } from '#lib/i18n/locale.svelte.ts';

  const t = $derived(common());
</script>

<footer class="rodape">
  <nav aria-label={t.footerMenu}>
    <!-- Plain addresses: the audience page draws this footer without the SvelteKit router. -->
    <!-- eslint-disable svelte/no-navigation-without-resolve -->
    <a href="/privacidade">{t.privacy}</a>
    <a href="/termos">{t.terms}</a>
    <!-- eslint-enable svelte/no-navigation-without-resolve -->
  </nav>
  <div role="group" aria-label={t.language}>
    {#each LOCALES as option (option)}
      <button
        type="button"
        lang={option}
        aria-pressed={locale.current === option}
        onclick={() => setLocale(option)}
      >
        {t.languageNames[option]}
      </button>
    {/each}
  </div>
</footer>

<style>
  .rodape {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 8px 24px;
    padding: 12px var(--margem);
    background: var(--leitura-fundo);
    color: var(--leitura-texto);
    font-size: 16px;
  }

  nav,
  [role='group'] {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 20px;
  }

  a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
  }

  button {
    min-height: 44px;
    padding: 0 4px;
    border: 0;
    background: none;
  }

  button[aria-pressed='true'] {
    font-weight: 700;
    text-decoration: underline;
    text-decoration-thickness: var(--linha);
    text-underline-offset: 6px;
    text-decoration-color: var(--destaque);
  }
</style>
