<script setup lang="ts">
defineProps<{ title: string }>();
</script>

<template>
  <article
    class="max-w-prose py-8 leading-relaxed [&_h2]:mt-8 [&_h2]:mb-2 [&_h2]:text-2xl [&_h2]:font-semibold [&_li]:mt-1 [&_p]:mt-3 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-5"
  >
    <h1 class="text-4xl font-semibold">{{ title }}</h1>
    <slot />
  </article>
</template>
