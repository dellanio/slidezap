<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';

  interface Props extends HTMLAttributes<HTMLElement> {
    /** `leitura` and `leve` follow the theme; the others are the same in both. */
    cor?: 'violeta' | 'azul' | 'indigo' | 'tinta' | 'papel' | 'lilas' | 'leitura' | 'leve';
    elemento?: 'div' | 'section' | 'article' | 'main' | 'nav' | 'footer';
    children: Snippet;
  }

  let { cor = 'leitura', elemento = 'div', children, class: extra, ...rest }: Props = $props();
</script>

<svelte:element this={elemento} {...rest} class={['bloco', cor, extra]}>
  {@render children()}
</svelte:element>

<style>
  .bloco {
    padding: var(--margem);
  }

  /* Dark blocks: azul for the main action and highlights. */
  .violeta,
  .indigo,
  .tinta {
    color: var(--papel);
    --botao-fundo: var(--azul);
    --botao-texto: var(--tinta);
    --destaque: var(--azul);
    --sobre-destaque: var(--tinta);
  }

  .violeta {
    background: var(--violeta);
  }

  .indigo {
    background: var(--indigo);
  }

  .tinta {
    background: var(--tinta);
    --botao-secundario-fundo: var(--tinta-3);
  }

  .azul {
    background: var(--azul);
    color: var(--tinta);
    --botao-fundo: var(--tinta);
    --botao-texto: var(--papel);
    --destaque: var(--tinta);
    --sobre-destaque: var(--papel);
  }

  .papel,
  .lilas {
    color: var(--tinta);
    --botao-secundario-fundo: var(--tinta);
    --botao-fundo: var(--violeta);
    --botao-texto: var(--papel);
    --destaque: var(--violeta);
    --sobre-destaque: var(--papel);
  }

  .papel {
    background: var(--papel);
  }

  .lilas {
    background: var(--lilas);
  }

  .leitura {
    background: var(--leitura-fundo);
    color: var(--leitura-texto);
  }

  .leve {
    background: var(--leitura-leve);
    color: var(--leitura-texto);
  }
</style>
