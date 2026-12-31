<script setup lang="ts">
import type { LibraryTotals, PlayerProfileDTO } from "#shared/types/api";
/** En-tête d'un joueur : qui il est, ses chiffres, et ce qu'on peut faire avec lui */
const props = defineProps<{ player: PlayerProfileDTO; totals?: LibraryTotals }>();
const emit = defineEmits<{ changed: []; add: [] }>();
const { t } = useI18n();
const live = useLiveStore();
const { start } = useCompose();
const { busy, run } = useAction();
const { month, hours, number } = useFormat();
const { items } = usePlayerActions(() => ({
  ...props.player,
  muted: live.friends.find((friend) => friend.id === props.player.id)?.muted,
}));
const request = (method: "POST" | "DELETE") =>
  run(async () => {
    const { id } = props.player;
    if (method === "POST") await $fetch("/api/friends", { method, body: { id } });
    else await $fetch(`/api/friends/${id}`, { method });
    await live.loadFriends();
    emit("changed");
  });
const figures = computed(() =>
  props.totals
    ? [
        {
          value: t("games.playtimeShort", { h: hours(props.totals.playtimeMinutes) }),
          label: t("hub.figures.time"),
        },
        { value: number(props.totals.games), label: t("hub.figures.games") },
        { value: number(props.totals.unlocked), label: t("hub.figures.unlocked") },
      ]
    : [],
);
</script>

<template>
  <header class="flex flex-wrap items-center gap-x-8 gap-y-5">
    <div class="flex min-w-0 grow items-center gap-5">
      <UAvatar :src="player.avatarUrl ?? undefined" :alt="player.displayName" size="3xl" />
      <div class="min-w-0">
        <h1 class="truncate text-4xl font-semibold">{{ player.displayName }}</h1>
        <p class="text-muted">
          @{{ player.username }}. {{ $t("player.since", { date: month(player.memberSince) }) }}
        </p>
        <PresenceText v-if="player.presence" class="mt-1" :presence="player.presence" />
      </div>
    </div>
    <dl v-if="figures.length" class="flex gap-8">
      <div v-for="figure in figures" :key="figure.label" class="flex flex-col-reverse">
        <dt class="text-sm text-muted">{{ figure.label }}</dt>
        <dd class="font-display text-3xl leading-tight font-semibold tabular-nums">
          {{ figure.value }}
        </dd>
      </div>
    </dl>
    <div v-if="player.relation === 'self'" class="flex gap-2">
      <UButton
        color="neutral"
        variant="subtle"
        icon="i-lucide-plus"
        :label="$t('library.add')"
        @click="emit('add')"
      />
      <UButton
        to="/settings"
        color="neutral"
        variant="ghost"
        icon="i-lucide-settings"
        :aria-label="$t('nav.settings')"
      />
    </div>
    <div v-else class="flex flex-wrap gap-2">
      <template v-if="player.relation === 'friend'">
        <UButton
          icon="i-lucide-chevrons-up"
          :label="$t('friends.call')"
          @click="start({ friendIds: [player.id], game: player.presence?.game ?? undefined })"
        />
        <UButton
          v-if="player.seesLibrary"
          color="neutral"
          variant="subtle"
          icon="i-lucide-scale"
          :label="$t('compare.title')"
          :to="`/u/${player.username}/compare`"
        />
      </template>
      <UButton
        v-else-if="player.relation === 'outgoing'"
        color="neutral"
        variant="subtle"
        :label="$t('friends.cancelRequest')"
        :loading="busy"
        @click="request('DELETE')"
      />
      <UButton
        v-else
        icon="i-lucide-user-plus"
        :label="player.relation === 'incoming' ? $t('player.respond') : $t('friends.add')"
        :loading="busy"
        @click="request('POST')"
      />
      <UDropdownMenu :items="items" :content="{ align: 'end' }">
        <UButton
          color="neutral"
          variant="ghost"
          icon="i-lucide-ellipsis"
          :aria-label="$t('common.more')"
        />
      </UDropdownMenu>
    </div>
  </header>
</template>
