<script lang="ts">
  import { page } from '$app/state';
  import { errors } from '#lib/i18n/errors/index.ts';
  import PaginaMinima from '#lib/ui/PaginaMinima.svelte';

  const t = $derived(errors());
</script>

<PaginaMinima titulo={String(page.status)}>
  <p>{page.status === 404 ? t.not_found : t.internal}</p>
</PaginaMinima>
