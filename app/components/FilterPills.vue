<script setup lang="ts" generic="T extends string">
/** Filtre à un choix, en pastilles */
const model = defineModel<T>({ required: true });
defineProps<{ label: string; items: { value: T; label: string }[] }>();
</script>

<template>
  <div role="group" :aria-label="label" class="flex flex-wrap gap-2">
    <button
      v-for="item in items"
      :key="item.value"
      type="button"
      :aria-pressed="model === item.value"
      class="rounded-full border px-3.5 py-1.5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      :class="
        model === item.value
          ? 'border-transparent bg-inverted text-inverted'
          : 'border-accented hover:bg-elevated'
      "
      @click="model = item.value"
    >
      {{ item.label }}
    </button>
  </div>
</template>
