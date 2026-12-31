<script setup lang="ts">
import type { LibraryEntry } from "#shared/types/api";
/** Jeux presque finis à 100 %, avec ce qu'il reste à obtenir */
const props = defineProps<{ games: LibraryEntry[]; compareWith?: string }>();
const query = computed(() => (props.compareWith ? { with: props.compareWith } : undefined));
const left = (game: LibraryEntry) => game.achievements!.total - game.achievements!.unlocked;
const percent = (game: LibraryEntry) =>
  (game.achievements!.unlocked / game.achievements!.total) * 100;
</script>

<template>
  <ul class="grid gap-3">
    <li v-for="game in games" :key="game.id">
      <NuxtLink :to="{ path: `/g/${game.slug}`, query }" class="group flex items-center gap-3">
        <GameCover class="w-9 shrink-0" :name="game.name" :cover-url="game.coverUrl" />
        <span class="grid min-w-0 grow gap-2">
          <span class="flex items-baseline justify-between gap-3">
            <span class="truncate font-medium group-hover:underline">{{ game.name }}</span>
            <span class="shrink-0 text-sm text-muted">
              {{ $t("hub.left", { n: left(game) }, left(game)) }}
            </span>
          </span>
          <span class="h-1 overflow-hidden rounded-full bg-accented" aria-hidden="true">
            <span class="block h-full bg-secondary" :style="{ width: `${percent(game)}%` }" />
          </span>
        </span>
      </NuxtLink>
    </li>
  </ul>
</template>
