<script lang="ts">
  import { APP_ORIGIN } from '$app/env/public';
  import Guia from '#lib/site/guides/Guia.svelte';
  import { phoneSlides } from '#lib/site/guides/phoneSlides.ts';
</script>

<Guia guide={phoneSlides} origin={APP_ORIGIN} />
