<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLAnchorAttributes, HTMLAttributes, HTMLButtonAttributes } from 'svelte/elements';

  interface Props
    extends
      HTMLAttributes<HTMLElement>,
      Pick<HTMLButtonAttributes, 'form'>,
      Pick<HTMLAnchorAttributes, 'target' | 'rel'> {
    variante?: 'principal' | 'secundario' | 'claro';
    /** With `href` the button is a link. */
    href?: string;
    type?: 'button' | 'submit' | 'reset';
    disabled?: boolean;
    children: Snippet;
  }

  let {
    variante = 'principal',
    href,
    type = 'button',
    disabled = false,
    children,
    class: extra,
    ...rest
  }: Props = $props();
</script>

{#if href !== undefined}
  <!-- A disabled link has no destination, which also takes it out of the tab order. -->
  <!-- eslint-disable svelte/no-navigation-without-resolve -- the caller resolves the path -->
  <a
    {...rest}
    class={['botao', variante, extra]}
    href={disabled ? undefined : href}
    role={disabled ? 'link' : undefined}
    aria-disabled={disabled ? 'true' : undefined}
  >
    {@render children()}
  </a>
{:else}
  <button {...rest} class={['botao', variante, extra]} {type} {disabled}>
    {@render children()}
  </button>
{/if}

<style>
  .botao {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    min-height: var(--toque);
    padding: 6px 22px;
    border: 0;
    font-size: 19px;
    font-weight: 700;
    line-height: 1.2;
    text-align: center;
    text-decoration: none;
  }

  .principal {
    background: var(--botao-fundo);
    color: var(--botao-texto);
  }

  .secundario {
    background: var(--botao-secundario-fundo);
    color: var(--papel);
  }

  .claro {
    background: var(--papel);
    color: var(--tinta);
  }

  .botao:hover:not(:disabled, [aria-disabled='true']) {
    filter: brightness(0.88);
  }

  /* The press answers at once, before the network does. */
  .botao:active:not(:disabled, [aria-disabled='true']) {
    translate: 0 3px;
  }

  .botao:disabled,
  .botao[aria-disabled='true'] {
    background: var(--lilas);
    color: var(--apoio);
  }
</style>
