<script setup lang="ts">
import type { LibraryEntry } from "#shared/types/api";
/** Quelques jeux et la date de leur dernière partie */
defineProps<{ games: LibraryEntry[]; compareWith?: string }>();
const { ago } = useFormat();
</script>

<template>
  <ul class="grid gap-3 sm:grid-cols-3">
    <li v-for="game in games" :key="game.id" class="min-w-0">
      <NuxtLink
        :to="{ path: `/g/${game.slug}`, query: compareWith ? { with: compareWith } : undefined }"
        class="group flex items-center gap-3 rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
        :title="game.name"
      >
        <GameCover class="w-11 shrink-0" :name="game.name" :cover-url="game.coverUrl" />
        <span class="min-w-0">
          <span class="line-clamp-2 leading-tight font-medium group-hover:underline">
            {{ game.name }}
          </span>
          <span v-if="game.lastPlayedAt" class="block truncate text-sm text-muted">
            {{ ago(game.lastPlayedAt) }}
          </span>
        </span>
      </NuxtLink>
    </li>
  </ul>
</template>
