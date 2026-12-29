<script setup lang="ts">
import type { GameCard, LibraryEntry, PlayerCard } from "#shared/types/api";
definePageMeta({ public: true });
interface GamePage extends GameCard {
  summary: string | null;
  genres: string[];
  platforms: string[];
  multiplayer: boolean | null;
}
interface MyGame {
  muted: boolean;
  friends: PlayerCard[];
  mine: LibraryEntry | null;
}
const route = useRoute();
const store = useMeStore();
const { start } = useCompose();
const { hours, ago } = useFormat();
const { run } = useAction();
const slug = computed(() => String(route.params.slug));
const { data: game, error } = await useFetch<GamePage>(() => `/api/public/games/${slug.value}`);
if (error.value) throw createError({ statusCode: 404, fatal: true });

const mine = ref<MyGame | null>(null);
const planning = ref(false);
async function loadMine() {
  mine.value = store.me?.username ? await $fetch<MyGame>(`/api/games/${slug.value}`) : null;
}
watch(
  () => [store.me?.id, slug.value],
  () => void loadMine().catch(() => {}),
  { immediate: import.meta.client },
);
const toggleMute = () =>
  run(async () => {
    await $fetch("/api/mutes", {
      method: "PUT",
      body: { gameId: game.value!.id, muted: !mine.value?.muted },
    });
    await loadMine();
  });
useSeoMeta({
  title: () => `${game.value?.name} - Calltoarms`,
  description: () => game.value?.summary?.slice(0, 160),
  ogTitle: () => game.value?.name,
  ogDescription: () => game.value?.summary?.slice(0, 160),
  ogImage: () => game.value?.coverUrl ?? undefined,
});
</script>

<template>
  <article v-if="game" class="grid items-start gap-8 py-4 sm:grid-cols-[14rem_1fr]">
    <GameCover class="w-40 sm:w-full" :name="game.name" :cover-url="game.coverUrl" />
    <div class="grid gap-5">
      <div>
        <h1 class="text-5xl leading-none font-semibold">{{ game.name }}</h1>
        <p class="mt-2 text-muted">
          {{ [game.releaseYear, ...game.genres.slice(0, 3)].filter(Boolean).join(", ") }}
        </p>
      </div>
      <div class="flex flex-wrap gap-3">
        <template v-if="store.me?.username">
          <UButton
            size="lg"
            icon="i-lucide-chevrons-up"
            :label="$t('call.new')"
            @click="start({ game })"
          />
          <UButton
            size="lg"
            color="neutral"
            variant="subtle"
            icon="i-lucide-calendar-plus"
            :label="$t('games.plan')"
            @click="planning = true"
          />
          <UButton
            v-if="mine"
            size="lg"
            color="neutral"
            variant="ghost"
            :icon="mine.muted ? 'i-lucide-bell' : 'i-lucide-bell-off'"
            :label="$t(mine.muted ? 'games.unmute' : 'games.mute')"
            @click="toggleMute"
          />
        </template>
        <UButton
          v-else
          size="lg"
          external
          :to="`/api/auth/login?returnTo=/g/${slug}`"
          :label="$t('landing.login')"
        />
      </div>
      <p class="text-muted">
        <template v-if="game.maxPlayers"
          >{{ $t("games.players", { n: game.maxPlayers }) }}.
        </template>
        <template v-else-if="game.multiplayer === false">{{ $t("games.solo") }}. </template>
        {{ game.platforms.slice(0, 8).join(", ") }}
      </p>
      <p v-if="mine?.mine" class="font-medium">
        {{ $t("games.playtime", { h: hours(mine.mine.playtimeMinutes) }) }}
        <span v-if="mine.mine.lastPlayedAt" class="text-muted">
          {{ $t("games.lastPlayed", { date: ago(mine.mine.lastPlayedAt) }) }}
        </span>
      </p>
      <section v-if="mine?.friends.length">
        <h2 class="mb-2 text-xl font-semibold">{{ $t("games.friendsWho") }}</h2>
        <div class="flex flex-wrap gap-2">
          <UButton
            v-for="friend in mine.friends"
            :key="friend.id"
            :to="`/u/${friend.username}`"
            :avatar="{ src: friend.avatarUrl ?? undefined, alt: friend.displayName }"
            :label="friend.displayName"
            color="neutral"
            variant="subtle"
          />
        </div>
      </section>
      <p v-if="game.summary" class="max-w-prose leading-relaxed">{{ game.summary }}</p>
      <p class="text-sm text-muted">{{ $t("games.source") }}</p>
    </div>
    <SessionForm v-if="store.me?.username" v-model:open="planning" :initial-game="game" />
  </article>
</template>
