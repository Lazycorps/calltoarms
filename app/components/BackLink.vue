<script setup lang="ts">
defineProps<{ to: string; label: string }>();
</script>

<template>
  <NuxtLink :to="to" class="flex items-center gap-2 justify-self-start font-medium hover:underline">
    <UIcon name="i-lucide-arrow-left" class="size-4" />{{ label }}
  </NuxtLink>
</template>
