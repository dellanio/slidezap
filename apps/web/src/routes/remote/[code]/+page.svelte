<script lang="ts">
  import { remote } from '#lib/i18n/remote/index.ts';
  import PaginaMinima from '#lib/ui/PaginaMinima.svelte';
</script>

<PaginaMinima titulo={remote().title} />
