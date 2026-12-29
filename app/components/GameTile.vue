<script setup lang="ts">
import type { GameCard } from "#shared/types/api";
defineProps<{ game: GameCard; detail?: string; query?: Record<string, string> }>();
const { start } = useCompose();
</script>

<template>
  <article class="group relative min-w-0">
    <NuxtLink
      :to="{ path: `/g/${game.slug}`, query }"
      class="block rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
    >
      <GameCover :name="game.name" :cover-url="game.coverUrl" />
      <h3 class="mt-2 line-clamp-2 leading-tight font-semibold">{{ game.name }}</h3>
      <p v-if="detail" class="text-sm text-muted">{{ detail }}</p>
      <slot />
    </NuxtLink>
    <slot name="action" />
    <UButton
      class="absolute top-2 right-2 transition-opacity focus-visible:opacity-100 md:opacity-0 md:group-hover:opacity-100"
      icon="i-lucide-chevrons-up"
      size="sm"
      square
      :aria-label="`${$t('call.new')} : ${game.name}`"
      @click="start({ game })"
    />
  </article>
</template>
