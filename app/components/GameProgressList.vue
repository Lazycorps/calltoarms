<script setup lang="ts">
import type { LibraryEntry } from "#shared/types/api";
/** Quelques jeux en ligne : `by` choisit entre le temps de jeu et les succès */
const props = defineProps<{
  games: LibraryEntry[];
  by: "playtime" | "achievements";
  compareWith?: string;
}>();
const { hours } = useFormat();
const query = computed(() => (props.compareWith ? { with: props.compareWith } : undefined));
</script>

<template>
  <ul class="grid gap-3">
    <li v-for="game in games" :key="game.id">
      <NuxtLink :to="{ path: `/g/${game.slug}`, query }" class="group flex items-center gap-3">
        <GameCover class="w-11 shrink-0" :name="game.name" :cover-url="game.coverUrl" />
        <span class="min-w-0 grow">
          <span class="block truncate font-medium group-hover:underline">{{ game.name }}</span>
          <span v-if="by === 'playtime'" class="block text-sm text-muted">
            {{ $t("games.playtimeShort", { h: hours(game.playtimeMinutes) }) }}
          </span>
          <AchievementBar v-else-if="game.achievements" :progress="game.achievements" />
        </span>
      </NuxtLink>
    </li>
  </ul>
</template>
