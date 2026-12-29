<script setup lang="ts">
import type { LibraryEntry } from "#shared/types/api";
/** Rangée de jeux joués récemment ; défile sur petit écran */
const props = defineProps<{ games: LibraryEntry[]; compareWith?: string }>();
const { ago, hours } = useFormat();
const query = computed(() => (props.compareWith ? { with: props.compareWith } : undefined));
</script>

<template>
  <div
    class="-mx-4 grid auto-cols-[8.5rem] grid-flow-col gap-4 overflow-x-auto px-4 pb-2 md:mx-0 md:auto-cols-auto md:grid-flow-row md:grid-cols-6 md:overflow-visible md:p-0"
  >
    <GameTile v-for="game in games" :key="game.id" :game="game" :query="query">
      <p class="text-sm text-muted">
        <span class="block">{{ game.lastPlayedAt ? ago(game.lastPlayedAt) : "" }}</span>
        {{ $t("games.playtimeShort", { h: hours(game.playtimeMinutes) }) }}
      </p>
      <FinishedText class="text-sm" :game="game" />
      <AchievementBar v-if="game.achievements" class="mt-1" :progress="game.achievements" />
    </GameTile>
  </div>
</template>
