<script setup lang="ts">
defineProps<{ compact?: boolean }>();
</script>

<template>
  <span class="flex items-center gap-2 text-highlighted">
    <svg viewBox="12 14 40 41" class="h-7 w-7" aria-hidden="true">
      <path d="M14 34 32 16l18 18v9L32 25 14 43z" class="fill-primary" />
      <path d="m22 45 10-10 10 10v8L32 43 22 53z" fill="currentColor" />
    </svg>
    <span :class="compact ? 'sr-only' : 'font-display text-xl font-semibold'">Calltoarms</span>
  </span>
</template>
