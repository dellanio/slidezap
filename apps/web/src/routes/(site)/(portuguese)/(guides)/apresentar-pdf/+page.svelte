<script lang="ts">
  import { APP_ORIGIN } from '$app/env/public';
  import Guia from '#lib/site/guides/Guia.svelte';
  import { presentPdf } from '#lib/site/guides/presentPdf.ts';
</script>

<Guia guide={presentPdf} origin={APP_ORIGIN} />
