<script setup lang="ts">
const props = defineProps<{ url: string | null; locked?: boolean }>();
const broken = ref(false);
watch(
  () => props.url,
  () => (broken.value = false),
);
</script>

<template>
  <span
    class="grid size-11 shrink-0 place-items-center overflow-hidden rounded-md bg-elevated"
    aria-hidden="true"
  >
    <img
      v-if="url && !broken"
      :src="url"
      alt=""
      loading="lazy"
      class="size-full object-cover"
      :class="{ 'opacity-50 grayscale': locked }"
      @error="broken = true"
    />
    <UIcon v-else :name="locked ? 'i-lucide-lock' : 'i-lucide-trophy'" class="size-5 text-muted" />
  </span>
</template>
