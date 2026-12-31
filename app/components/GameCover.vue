<script setup lang="ts">
const props = defineProps<{ name: string; coverUrl: string | null }>();
const broken = ref(false);
watch(
  () => props.coverUrl,
  () => (broken.value = false),
);
</script>

<template>
  <span class="@container relative block aspect-3/4 overflow-hidden rounded-md bg-elevated">
    <img
      v-if="coverUrl && !broken"
      :src="coverUrl"
      alt=""
      loading="lazy"
      class="size-full object-cover"
      @error="broken = true"
    />
    <span
      v-else
      class="grid size-full place-items-center p-1.5 text-center font-display leading-tight font-semibold text-white"
      :style="{ backgroundColor: tintOf(name) }"
      aria-hidden="true"
    >
      <span class="text-sm @[3.25rem]:hidden">{{ initialsOf(name) }}</span>
      <span class="line-clamp-4 hidden text-sm @[3.25rem]:block @[7rem]:text-xl">{{ name }}</span>
    </span>
  </span>
</template>
