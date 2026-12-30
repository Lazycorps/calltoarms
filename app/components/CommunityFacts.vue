<script setup lang="ts">
import type { CommunityCard } from "#shared/types/api";
defineProps<{ community: CommunityCard }>();
</script>

<template>
  <span class="flex flex-wrap items-center gap-x-3 text-sm text-muted">
    <span class="flex items-center gap-1.5">
      <UIcon
        :name="community.visibility === 'private' ? 'i-lucide-lock' : 'i-lucide-globe'"
        class="size-4"
      />
      {{ $t(`community.${community.visibility}`) }}
    </span>
    <span>{{ $t("community.members", { n: community.members }, community.members) }}</span>
    <span v-if="community.game" class="truncate">{{ community.game.name }}</span>
  </span>
</template>
