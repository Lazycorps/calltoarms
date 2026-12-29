<script setup lang="ts">
import type { AchievementHighlight } from "#shared/types/api";
/** Succès obtenus ; `by` choisit le détail affiché à droite */
defineProps<{ items: AchievementHighlight[]; by: "recent" | "rarest"; described?: boolean }>();
const { ago, percent } = useFormat();
</script>

<template>
  <ul class="divide-y divide-default">
    <li
      v-for="item in items"
      :key="`${item.platform}-${item.game.id}-${item.name}-${item.unlockedAt}`"
      class="flex items-center gap-3 py-2.5"
    >
      <AchievementIcon :url="item.iconUrl" />
      <div class="min-w-0 grow">
        <p class="truncate font-medium">{{ item.name }}</p>
        <p v-if="described && item.description" class="text-sm text-muted">
          {{ item.description }}
        </p>
        <NuxtLink
          :to="`/g/${item.game.slug}`"
          class="block truncate text-sm text-muted hover:underline"
          >{{ item.game.name }}</NuxtLink
        >
      </div>
      <p class="shrink-0 text-right text-sm text-muted">
        <span v-if="item.unlockedAt && (by === 'recent' || described)" class="block">
          {{ ago(item.unlockedAt) }}
        </span>
        <span v-if="item.rarity !== null && (by === 'rarest' || described)" class="block">
          {{ $t("achievements.rarity", { n: percent(item.rarity) }) }}
        </span>
      </p>
    </li>
  </ul>
</template>
