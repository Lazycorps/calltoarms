<script setup lang="ts">
import type { LiveEvent, PlayerCard } from "#shared/types/api";
const props = defineProps<{ slug: string; communityId: string }>();
const { run, busy } = useAction();
const { data: bans, refresh } = useLazyFetch<PlayerCard[]>(
  () => `/api/communities/${props.slug}/bans`,
  { default: () => [] },
);
const watched: LiveEvent["type"][] = ["community"];
useLiveRefresh(watched, refresh, () => props.communityId);
const unban = (id: string) =>
  run(async () => {
    await $fetch(`/api/communities/${props.slug}/bans/${id}`, { method: "DELETE" });
    await refresh();
  });
</script>

<template>
  <section v-if="bans.length">
    <SectionHead :title="$t('community.bans')" />
    <ul class="divide-y divide-default">
      <PlayerRow v-for="player in bans" :key="player.id" :player="player">
        <UButton
          size="sm"
          color="neutral"
          variant="ghost"
          :label="$t('community.unban')"
          :disabled="busy"
          @click="unban(player.id)"
        />
      </PlayerRow>
    </ul>
  </section>
</template>
