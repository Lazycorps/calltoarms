<script setup lang="ts">
/** Choix à cocher d'un geste : une personne, un groupe, un jour */
defineProps<{ active: boolean }>();
</script>

<template>
  <button
    type="button"
    :aria-pressed="active"
    class="flex cursor-pointer items-center gap-2 border font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
    :class="
      active
        ? 'border-primary bg-primary/15 text-highlighted'
        : 'border-default text-muted hover:border-accented hover:text-default'
    "
  >
    <slot />
  </button>
</template>
