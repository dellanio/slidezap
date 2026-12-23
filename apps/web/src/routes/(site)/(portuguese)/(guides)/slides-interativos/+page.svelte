<script lang="ts">
  import { APP_ORIGIN } from '$app/env/public';
  import Guia from '#lib/site/guides/Guia.svelte';
  import { interactiveSlides } from '#lib/site/guides/interactiveSlides.ts';
</script>

<Guia guide={interactiveSlides} origin={APP_ORIGIN} />
