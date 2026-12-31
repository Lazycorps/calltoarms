<script setup lang="ts" generic="T extends string">
/** Filtre à un choix : liste en colonne, ou rangée qui défile sur petit écran */
const model = defineModel<T>({ required: true });
defineProps<{ title: string; items: { value: T; label: string; count: number }[] }>();
</script>

<template>
  <section>
    <h2 class="mb-1 font-sans text-sm font-semibold text-muted max-lg:sr-only">{{ title }}</h2>
    <ul class="flex gap-1.5 overflow-x-auto lg:grid lg:gap-0.5">
      <li v-for="item in items" :key="item.value" class="shrink-0">
        <button
          type="button"
          :aria-pressed="model === item.value"
          class="flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left font-medium focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
          :class="
            model === item.value
              ? 'bg-elevated text-highlighted'
              : 'text-muted hover:bg-elevated/50 hover:text-default'
          "
          @click="model = item.value"
        >
          {{ item.label }}
          <span class="text-sm tabular-nums">{{ item.count }}</span>
        </button>
      </li>
    </ul>
  </section>
</template>
