<script setup lang="ts">
import type {
  AchievementSetDTO,
  GameCard,
  LibraryEntry,
  Platform,
  PlayerCard,
} from "#shared/types/api";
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
const adding = ref(false);
interface GameAchievements {
  friend: PlayerCard | null;
  sets: AchievementSetDTO[];
}
const achievements = ref<GameAchievements | null>(null);
const { platformName, platformIcon } = usePlatforms();
/** Ami à qui se comparer, dans l'adresse pour que le lien se garde */
const rival = computed(() => (route.query.with ? String(route.query.with) : undefined));
const loadAchievements = (friend?: string) =>
  $fetch<GameAchievements>(`/api/games/${slug.value}/achievements`, { query: { with: friend } });
async function loadMine() {
  if (!store.me?.username) return void (mine.value = achievements.value = null);
  [mine.value, achievements.value] = await Promise.all([
    $fetch<MyGame>(`/api/games/${slug.value}`),
    // Ami devenu inaccessible : montrer au moins mes propres succès
    loadAchievements(rival.value).catch(() => loadAchievements().catch(() => null)),
  ]);
}
watch(
  () => [store.me?.id, slug.value, rival.value],
  () => void loadMine().catch(() => {}),
  { immediate: import.meta.client },
);
useLiveRefresh(
  ["library"],
  () => loadMine().catch(() => {}),
  () => store.me?.id ?? "",
);
const removeCopy = (platform: Platform) =>
  run(async () => {
    await $fetch("/api/library", { method: "DELETE", body: { gameId: game.value!.id, platform } });
    await loadMine();
  });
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
      <div v-if="mine?.mine" class="grid gap-1">
        <p class="font-medium">
          {{ $t("games.playtime", { h: hours(mine.mine.playtimeMinutes) }) }}
          <span v-if="mine.mine.lastPlayedAt" class="font-normal text-muted">
            {{ $t("games.lastPlayed", { date: ago(mine.mine.lastPlayedAt) }) }}
          </span>
        </p>
        <FinishedText :game="mine.mine" />
        <ul class="grid gap-1">
          <li
            v-for="copy in mine.mine.copies"
            :key="copy.platform"
            class="flex items-center gap-2 text-muted"
          >
            <UIcon :name="platformIcon(copy.platform)" class="size-4" />
            {{ platformName(copy.platform) }},
            {{ $t("games.playtimeShort", { h: hours(copy.playtimeMinutes) }) }}
            <template v-if="copy.missing">({{ $t("library.missing") }})</template>
            <UButton
              v-if="copy.manual"
              size="xs"
              color="neutral"
              variant="ghost"
              icon="i-lucide-x"
              :aria-label="$t('library.remove', { name: platformName(copy.platform) })"
              @click="removeCopy(copy.platform)"
            />
          </li>
        </ul>
      </div>
      <div v-if="mine" class="flex flex-wrap gap-2">
        <FinishedButton v-if="mine.mine" :game="mine.mine" @changed="loadMine" />
        <UButton
          color="neutral"
          variant="subtle"
          icon="i-lucide-plus"
          :label="$t('library.addThis')"
          @click="adding = true"
        />
      </div>
      <section v-if="mine?.friends.length">
        <h2 class="mb-2 text-xl font-semibold">{{ $t("games.friendsWho") }}</h2>
        <div class="flex flex-wrap gap-2">
          <UButton
            v-for="friend in mine.friends"
            :key="friend.id"
            :to="{ query: rival === friend.username ? {} : { with: friend.username } }"
            :variant="rival === friend.username ? 'solid' : 'subtle'"
            :aria-pressed="rival === friend.username"
            :avatar="{ src: friend.avatarUrl ?? undefined, alt: friend.displayName }"
            :label="friend.displayName"
            color="neutral"
          />
        </div>
        <p v-if="achievements?.sets.length && !rival" class="mt-2 text-sm text-muted">
          {{ $t("compare.pick") }}
        </p>
      </section>
      <p v-if="game.summary" class="max-w-prose leading-relaxed">{{ game.summary }}</p>
      <section v-if="achievements?.sets.length">
        <SectionHead :title="$t('achievements.title')" />
        <AchievementList :key="slug" :sets="achievements.sets" :friend="achievements.friend" />
      </section>
      <p class="text-sm text-muted">{{ $t("games.source") }}</p>
    </div>
    <SessionForm v-if="store.me?.username" v-model:open="planning" :initial-game="game" />
    <ManualGameForm
      v-if="store.me?.username"
      v-model:open="adding"
      :initial-game="game"
      @saved="loadMine"
    />
  </article>
</template>
