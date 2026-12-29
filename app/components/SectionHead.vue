<script setup lang="ts">
defineProps<{ title: string }>();
</script>

<template>
  <div class="mb-3 flex items-baseline justify-between gap-4">
    <h2 class="text-2xl font-semibold">{{ title }}</h2>
    <slot />
  </div>
</template>
