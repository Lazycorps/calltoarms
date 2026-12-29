<script setup lang="ts">
import type { GameCard, GameChoice, LibraryEntry } from "#shared/types/api";
const { t } = useI18n();
const store = useMeStore();
const live = useLiveStore();
const { hours } = useFormat();
const text = ref("");
const query = refDebounced(
  computed(() => text.value.trim()),
  250,
);
const tab = ref("trending");
const tabs = computed(() => [
  { value: "trending", label: t("games.trending") },
  { value: "library", label: t("games.library") },
  { value: "common", label: t("games.common") },
]);
const { data: trends, status: trendStatus } = useLazyFetch<GameChoice[]>("/api/games/trends", {
  default: () => [],
});
const { data: profile, refresh } = useLazyFetch<{ library: LibraryEntry[] | null }>(
  () => `/api/players/${store.me?.username}`,
);
useLiveRefresh(["library"], refresh);

const results = ref<GameChoice[] | null>(null);
watch(query, async (value) => {
  if (value.length < 2) return void (results.value = null);
  const found = await $fetch<GameChoice[]>("/api/games/search", { query: { q: value } }).catch(
    () => [],
  );
  if (value === query.value) results.value = found;
});

const group = ref<string[]>([]);
const common = ref<GameCard[] | null>(null);
const { run } = useAction();
watch(group, async (ids) => {
  if (!ids.length) return void (common.value = null);
  await run(async () => {
    common.value = await $fetch<GameCard[]>("/api/games/common", {
      query: { with: ids.join(",") },
    });
  });
});
useHead({ title: () => `${t("games.title")} - Calltoarms` });
</script>

<template>
  <div class="grid gap-6 pb-8">
    <h1 class="text-4xl font-semibold">{{ $t("games.title") }}</h1>
    <UInput
      v-model="text"
      size="xl"
      icon="i-lucide-search"
      type="search"
      :placeholder="$t('games.search')"
      :aria-label="$t('games.search')"
      class="max-w-xl"
    />
    <template v-if="results">
      <p v-if="!results.length" class="text-muted">{{ $t("picker.none", { q: query }) }}</p>
      <div class="cover-grid">
        <GameTile
          v-for="game in results"
          :key="game.id"
          :game="game"
          :detail="game.releaseYear ? String(game.releaseYear) : undefined"
        />
      </div>
    </template>
    <template v-else>
      <UTabs v-model="tab" :items="tabs" :content="false" variant="link" />
      <template v-if="tab === 'trending'">
        <div v-if="trends.length" class="cover-grid">
          <GameTile v-for="game in trends" :key="game.id" :game="game" />
        </div>
        <p v-else-if="trendStatus !== 'pending'" class="text-muted">
          {{ $t("games.trendingEmpty") }}
        </p>
      </template>
      <template v-else-if="tab === 'library'">
        <div v-if="profile?.library?.length" class="cover-grid">
          <GameTile
            v-for="game in profile.library"
            :key="game.id"
            :game="game"
            :detail="$t('games.playtimeShort', { h: hours(game.playtimeMinutes) })"
          />
        </div>
        <div v-else class="grid justify-items-start gap-4">
          <p class="text-muted">{{ $t("games.libraryEmpty") }}</p>
          <UButton to="/settings" icon="i-simple-icons-steam" :label="$t('games.linkSteam')" />
        </div>
      </template>
      <template v-else>
        <p class="max-w-prose text-muted">
          {{ live.friends.length ? $t("games.commonIntro") : $t("games.commonNoFriends") }}
        </p>
        <FriendPicker v-model="group" />
        <div v-if="common?.length" class="cover-grid">
          <GameTile v-for="game in common" :key="game.id" :game="game" />
        </div>
        <p v-else-if="common" class="text-muted">{{ $t("games.commonNone") }}</p>
      </template>
    </template>
  </div>
</template>
