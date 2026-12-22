<script lang="ts">
  import {
    APP_ORIGIN,
    CONTACT_EMAIL,
    IMAGES_PLACE,
    IMAGES_PLACE_EN,
    SERVER_PLACE,
    SERVER_PLACE_EN,
  } from '$app/env/public';
  import LegalPage from '#lib/site/LegalPage.svelte';
</script>

<LegalPage
  document="privacy"
  contact={CONTACT_EMAIL}
  origin={APP_ORIGIN}
  server={{ 'pt-BR': SERVER_PLACE, en: SERVER_PLACE_EN || SERVER_PLACE }}
  images={{ 'pt-BR': IMAGES_PLACE, en: IMAGES_PLACE_EN || IMAGES_PLACE }}
/>
