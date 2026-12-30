<script setup lang="ts">
import type { SessionDTO } from "#shared/types/api";
const props = defineProps<{ session: SessionDTO }>();
const { dateTime } = useFormat();
const going = computed(
  () => props.session.participants.filter((player) => player.status === "going").length,
);
</script>

<template>
  <NuxtLink
    :to="`/sessions/${session.id}`"
    class="flex gap-4 rounded-lg bg-muted p-3 hover:bg-elevated"
  >
    <GameCover class="w-14 shrink-0" :name="session.game.name" :cover-url="session.game.coverUrl" />
    <span class="grid min-w-0 content-center">
      <span class="font-semibold" :class="session.startsAt ? 'text-highlighted' : 'text-primary'">
        {{ session.startsAt ? dateTime(session.startsAt) : $t("sessions.polling") }}
      </span>
      <span class="truncate font-display text-lg leading-tight font-semibold">{{
        session.title
      }}</span>
      <span class="truncate text-sm text-muted">
        {{ session.community?.name ?? session.host.displayName }},
        {{ $t("sessions.goingCount", { n: going }, going) }}
      </span>
    </span>
  </NuxtLink>
</template>
