<script setup lang="ts">
import type { CommunityCard } from "#shared/types/api";
const props = defineProps<{ community: CommunityCard }>();
const live = useLiveStore();
const calls = computed(
  () => live.calls.filter((call) => call.community?.slug === props.community.slug).length,
);
const unread = computed(() =>
  live.chat
    .filter((item) => item.slug === props.community.slug)
    .reduce((sum, item) => sum + item.unread, 0),
);
</script>

<template>
  <NuxtLink
    :to="`/communities/${community.slug}`"
    class="flex gap-4 rounded-lg bg-muted p-4 hover:bg-elevated focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
  >
    <GameCover
      v-if="community.game"
      class="w-14 shrink-0 self-start"
      :name="community.game.name"
      :cover-url="community.game.coverUrl"
    />
    <span class="grid min-w-0 content-start gap-1">
      <span class="truncate text-lg font-semibold">{{ community.name }}</span>
      <CommunityFacts :community="community" />
      <span v-if="unread" class="text-sm font-semibold text-highlighted">
        {{ $t("chat.unread", { n: unread }, unread) }}
      </span>
      <span v-if="calls" class="text-sm font-semibold text-primary">
        {{ $t("community.activeCalls", { n: calls }, calls) }}
      </span>
      <span v-if="community.description" class="line-clamp-2 text-sm break-words">
        {{ community.description }}
      </span>
    </span>
  </NuxtLink>
</template>
