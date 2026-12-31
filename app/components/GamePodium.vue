<script setup lang="ts">
import type { LibraryEntry } from "#shared/types/api";
/** Les trois jeux les plus joués, du premier au troisième */
defineProps<{ games: LibraryEntry[]; compareWith?: string }>();
const { hours } = useFormat();
/** Le premier au centre ; l'ordre de lecture reste 1, 2, 3 */
const PLACES = [
  { order: "order-2", step: "h-24 bg-accented", rank: "text-4xl" },
  { order: "order-1", step: "h-18 bg-elevated", rank: "text-2xl" },
  { order: "order-3", step: "h-14 bg-elevated", rank: "text-xl" },
];
</script>

<template>
  <ol class="mx-auto grid max-w-md grid-cols-3 items-end gap-2">
    <li
      v-for="(game, index) in games.slice(0, 3)"
      :key="game.id"
      class="min-w-0"
      :class="PLACES[index]!.order"
    >
      <NuxtLink
        :to="{ path: `/g/${game.slug}`, query: compareWith ? { with: compareWith } : undefined }"
        class="group block rounded-md text-center focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
        :title="game.name"
      >
        <GameCover
          class="mx-auto"
          :class="index === 0 ? 'w-24' : 'w-18'"
          :name="game.name"
          :cover-url="game.coverUrl"
        />
        <p class="mt-2 truncate text-sm font-medium group-hover:underline">{{ game.name }}</p>
        <div
          class="mt-1.5 grid content-center rounded-t-md leading-tight"
          :class="PLACES[index]!.step"
        >
          <span class="font-display leading-none font-semibold" :class="PLACES[index]!.rank">
            {{ index + 1 }}
          </span>
          <span class="text-sm text-muted tabular-nums">
            {{ $t("games.playtimeShort", { h: hours(game.playtimeMinutes) }) }}
          </span>
        </div>
      </NuxtLink>
    </li>
  </ol>
</template>
