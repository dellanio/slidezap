<!-- The check that whoever opens the account is a person. Gives a token, or null without one. -->
<script lang="ts">
  import { SIGNUP_ACTION } from '@slidezap/protocol';
  import { loadTurnstile } from '#lib/auth/turnstile.ts';
  import { locale } from '#lib/i18n/locale.svelte.ts';
  import { panel } from '#lib/i18n/panel/index.ts';
  import Aviso from '#lib/ui/Aviso.svelte';
  import Botao from '#lib/ui/Botao.svelte';

  interface Props {
    siteKey: string;
    ontoken: (token: string | null) => void;
  }

  let { siteKey, ontoken }: Props = $props();
  const t = $derived(panel().auth);

  let failed = $state(false);
  let attempt = $state(0);

  function widget(language: string) {
    return (element: HTMLElement) => {
      let remove: (() => void) | null = null;
      let gone = false;
      const fail = () => {
        ontoken(null);
        failed = true;
      };

      loadTurnstile().then((turnstile) => {
        if (gone) return;
        const id = turnstile.render(element, {
          sitekey: siteKey,
          action: SIGNUP_ACTION,
          language,
          theme: 'light',
          size: 'flexible',
          'response-field': false,
          callback: (token) => ontoken(token),
          'expired-callback': () => ontoken(null),
          'error-callback': () => {
            fail();
            return true;
          },
          'unsupported-callback': fail,
        });
        if (id === undefined) fail();
        else remove = () => turnstile.remove(id);
      }, fail);

      return () => {
        gone = true;
        remove?.();
      };
    };
  }

  function again() {
    failed = false;
    attempt += 1;
  }
</script>

{#if failed}
  <Aviso tipo="erro">{t.checkFailed}</Aviso>
  <Botao variante="claro" onclick={again}>{panel().retry}</Botao>
{:else}
  {#key attempt}
    <div class="verificacao" {@attach widget(locale.current.toLowerCase())}></div>
  {/key}
{/if}

<style>
  /* The size of the widget, kept before it arrives so that the form does not jump. */
  .verificacao {
    min-height: 65px;
  }
</style>
