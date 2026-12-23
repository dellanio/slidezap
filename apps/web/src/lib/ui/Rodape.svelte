<script lang="ts">
  import { common } from '#lib/i18n/common/index.ts';
  import { LOCALES } from '#lib/i18n/detect.ts';
  import { locale, rememberLocale, setLocale } from '#lib/i18n/locale.svelte.ts';
  import { PAGES, type Translations } from '#lib/site/addresses.ts';

  interface Props {
    /** Where this page is in each language, when it has an address for each. */
    translations?: Translations | null;
  }

  let { translations = null }: Props = $props();
  const t = $derived(common());
</script>

<footer class="rodape">
  <nav aria-label={t.footerMenu}>
    <!-- Plain addresses: the audience page draws this footer without the SvelteKit router. -->
    <!-- eslint-disable svelte/no-navigation-without-resolve -->
    <a href={PAGES.privacy[locale.current]}>{t.privacy}</a>
    <a href={PAGES.terms[locale.current]}>{t.terms}</a>
  </nav>
  <div role="group" aria-label={t.language}>
    {#each LOCALES as option (option)}
      {#if translations}
        <!-- A full load: the whole document changes language. -->
        <a
          href={translations[option]}
          hreflang={option}
          lang={option}
          aria-current={locale.current === option ? 'page' : undefined}
          data-sveltekit-reload
          onclick={() => rememberLocale(option)}
        >
          {t.languageNames[option]}
        </a>
      {:else}
        <button
          type="button"
          lang={option}
          aria-pressed={locale.current === option}
          onclick={() => setLocale(option)}
        >
          {t.languageNames[option]}
        </button>
      {/if}
    {/each}
    <!-- eslint-enable svelte/no-navigation-without-resolve -->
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

  button,
  [role='group'] a {
    min-height: 44px;
    padding: 0 4px;
    border: 0;
    background: none;
    text-decoration: none;
  }

  button[aria-pressed='true'],
  [role='group'] a[aria-current] {
    font-weight: 700;
    text-decoration: underline;
    text-decoration-thickness: var(--linha);
    text-underline-offset: 6px;
    text-decoration-color: var(--destaque);
  }
</style>
