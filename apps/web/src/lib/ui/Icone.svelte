<script lang="ts">
  import { ICONS, type IconName } from './icons.ts';

  interface Props {
    nome: IconName;
    tamanho?: string;
    /** Only for an icon that stands alone; next to a word it stays decorative. */
    rotulo?: string;
  }

  let { nome, tamanho = '1.25em', rotulo }: Props = $props();
</script>

<svg
  width={tamanho}
  height={tamanho}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
  role={rotulo ? 'img' : undefined}
  aria-label={rotulo}
  aria-hidden={rotulo ? undefined : 'true'}
  focusable="false"
>
  <path d={ICONS[nome]} />
</svg>

<style>
  svg {
    flex: none;
  }
</style>
