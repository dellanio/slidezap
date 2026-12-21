<script lang="ts">
  import { audience } from '#lib/i18n/audience/index.ts';
  import PaginaMinima from '#lib/ui/PaginaMinima.svelte';
</script>

<PaginaMinima titulo={audience().title} />
