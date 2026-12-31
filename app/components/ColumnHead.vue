<script setup lang="ts">
/** Petit titre d'une colonne étroite, avec une action à droite */
defineProps<{ title: string }>();
</script>

<template>
  <div class="mb-1 flex min-h-8 items-center justify-between gap-2">
    <h2 class="font-sans text-sm font-semibold text-muted">{{ title }}</h2>
    <slot />
  </div>
</template>
