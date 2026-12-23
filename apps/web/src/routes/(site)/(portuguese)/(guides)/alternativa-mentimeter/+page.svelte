<script lang="ts">
  import { APP_ORIGIN } from '$app/env/public';
  import Guia from '#lib/site/guides/Guia.svelte';
  import { mentimeter } from '#lib/site/guides/mentimeter.ts';
</script>

<Guia guide={mentimeter} origin={APP_ORIGIN} />
