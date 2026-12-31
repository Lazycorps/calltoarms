<script setup lang="ts">
/** Ancienne adresse : la bibliothèque est maintenant sur le profil */
definePageMeta({
  redirect: (to) => `/u/${encodeURIComponent(String(to.params.username))}`,
});
</script>

<template>
  <div />
</template>
