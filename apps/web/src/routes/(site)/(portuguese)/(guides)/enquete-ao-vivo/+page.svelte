<script lang="ts">
  import { APP_ORIGIN } from '$app/env/public';
  import Guia from '#lib/site/guides/Guia.svelte';
  import { livePoll } from '#lib/site/guides/livePoll.ts';
</script>

<Guia guide={livePoll} origin={APP_ORIGIN} />
