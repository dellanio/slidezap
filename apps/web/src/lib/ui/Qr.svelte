<script lang="ts">
  import { common } from '#lib/i18n/common/index.ts';
  import { qrPath } from './qr.ts';

  interface Props {
    texto: string;
    rotulo?: string;
  }

  let { texto, rotulo }: Props = $props();
  const code = $derived(qrPath(texto));
</script>

<!-- Black on white in every theme, so that any camera can read it. -->
<svg
  viewBox="0 0 {code.size} {code.size}"
  role="img"
  aria-label={rotulo ?? common().qrCode}
  shape-rendering="crispEdges"
>
  <rect width={code.size} height={code.size} fill="#fff" />
  <path d={code.d} fill="#000" />
</svg>

<style>
  svg {
    width: 100%;
    height: auto;
  }
</style>
