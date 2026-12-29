<script setup lang="ts">
import type { LibrarySummary, PlayerCard, PresenceDTO, Relation } from "#shared/types/api";
interface PlayerPage extends PlayerCard {
  bio: string | null;
  memberSince: string;
  relation: Relation;
  presence: PresenceDTO | null;
  library: LibrarySummary | null;
}
const route = useRoute();
const { t } = useI18n();
const live = useLiveStore();
const { start } = useCompose();
const { busy, run } = useAction();
const { month } = useFormat();
const {
  data: player,
  error,
  refresh,
} = await useFetch<PlayerPage>(
  () => `/api/players/${encodeURIComponent(String(route.params.username))}`,
);
if (error.value) throw createError({ statusCode: 404, fatal: true });
useLiveRefresh(["friends", "presence"], refresh);
useLiveRefresh(["library"], refresh, () => player.value!.id);
const { items } = usePlayerActions(() => ({
  ...player.value!,
  muted: live.friends.find((friend) => friend.id === player.value!.id)?.muted,
}));
const add = () =>
  run(async () => {
    await $fetch("/api/friends", { method: "POST", body: { id: player.value!.id } });
    await Promise.all([refresh(), live.loadFriends()]);
  });
const cancel = () =>
  run(async () => {
    await $fetch(`/api/friends/${player.value!.id}`, { method: "DELETE" });
    await Promise.all([refresh(), live.loadFriends()]);
  });
useHead({ title: () => `${player.value?.displayName ?? ""} - Calltoarms` });
</script>

<template>
  <div v-if="player" class="grid gap-8 pb-8">
    <header class="flex flex-wrap items-center gap-5">
      <UAvatar :src="player.avatarUrl ?? undefined" :alt="player.displayName" size="3xl" />
      <div class="min-w-0 grow">
        <h1 class="truncate text-4xl font-semibold">{{ player.displayName }}</h1>
        <p class="text-muted">
          @{{ player.username }}. {{ $t("player.since", { date: month(player.memberSince) }) }}
        </p>
        <PresenceText v-if="player.presence" class="mt-1" :presence="player.presence" />
      </div>
      <div v-if="player.relation !== 'self'" class="flex gap-2">
        <UButton
          v-if="player.relation === 'friend'"
          icon="i-lucide-chevrons-up"
          :label="$t('friends.call')"
          @click="start({ friendId: player.id })"
        />
        <UButton
          v-if="player.relation === 'friend' && player.library"
          color="neutral"
          variant="subtle"
          icon="i-lucide-scale"
          :label="$t('compare.title')"
          :to="`/u/${player.username}/compare`"
        />
        <UButton
          v-if="player.relation === 'outgoing'"
          color="neutral"
          variant="subtle"
          :label="$t('friends.cancelRequest')"
          :loading="busy"
          @click="cancel"
        />
        <UButton
          v-else-if="player.relation !== 'friend'"
          icon="i-lucide-user-plus"
          :label="player.relation === 'incoming' ? $t('player.respond') : $t('friends.add')"
          :loading="busy"
          @click="add"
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
      <UButton
        v-else
        to="/settings"
        color="neutral"
        variant="subtle"
        icon="i-lucide-settings"
        :label="t('nav.settings')"
      />
    </header>
    <p v-if="player.bio" class="max-w-prose whitespace-pre-line">{{ player.bio }}</p>
    <section>
      <SectionHead :title="$t('player.library')" />
      <p v-if="!player.library" class="text-muted">{{ $t("player.libraryHidden") }}</p>
      <div v-else class="grid gap-7">
        <p v-if="!player.library.games" class="text-muted">{{ $t("player.libraryEmpty") }}</p>
        <LibraryFigures v-else :totals="player.library" />
        <GameShelf
          v-if="player.library.lastPlayed.length"
          :games="player.library.lastPlayed"
          :compare-with="player.relation === 'friend' ? player.username : undefined"
        />
        <UButton
          class="justify-self-start"
          size="lg"
          color="neutral"
          variant="subtle"
          icon="i-lucide-library-big"
          :label="player.relation === 'self' ? $t('hub.openMine') : $t('hub.open')"
          :to="`/u/${player.username}/library`"
        />
      </div>
    </section>
  </div>
</template>
