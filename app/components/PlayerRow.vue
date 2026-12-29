<script setup lang="ts">
import type { PlayerCard } from "#shared/types/api";
defineProps<{ player: PlayerCard; detail?: string }>();
</script>

<template>
  <li class="flex items-center gap-3 py-2.5">
    <NuxtLink :to="`/u/${player.username}`" class="flex min-w-0 grow items-center gap-3">
      <UAvatar :src="player.avatarUrl ?? undefined" :alt="player.displayName" size="lg" />
      <span class="min-w-0">
        <span class="block truncate font-semibold">{{ player.displayName }}</span>
        <span class="block truncate text-sm text-muted">{{ detail ?? `@${player.username}` }}</span>
      </span>
    </NuxtLink>
    <slot />
  </li>
</template>
