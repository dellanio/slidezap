<script lang="ts">
  import { CONTACT_EMAIL } from '$app/env/public';
  import LegalPage from '#lib/site/LegalPage.svelte';
</script>

<LegalPage document="terms" contact={CONTACT_EMAIL} />
