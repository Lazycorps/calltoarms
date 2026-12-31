<script setup lang="ts">
import type { GameAchievementsDTO, GameCard, MyGameDTO, Platform } from "#shared/types/api";
definePageMeta({ public: true, shell: "full" });
interface GamePage extends GameCard {
  summary: string | null;
  genres: string[];
  platforms: string[];
  multiplayer: boolean | null;
}
const route = useRoute();
const { t } = useI18n();
const store = useMeStore();
const { start, plan } = useCompose();
const { hours, ago } = useFormat();
const { run } = useAction();
const slug = computed(() => String(route.params.slug));
const { data: game, error } = await useFetch<GamePage>(() => `/api/public/games/${slug.value}`);
if (error.value) throw createError({ statusCode: 404, fatal: true });

const mine = ref<MyGameDTO | null>(null);
const adding = ref(false);
const achievements = ref<GameAchievementsDTO | null>(null);
const { platformName, platformIcon } = usePlatforms();
/** Ami à qui se comparer, dans l'adresse pour que le lien se garde */
const rival = computed(() => (route.query.with ? String(route.query.with) : undefined));
const loadAchievements = (friend?: string) =>
  $fetch<GameAchievementsDTO>(`/api/games/${slug.value}/achievements`, { query: { with: friend } });
async function loadMine() {
  if (!store.me?.username) return void (mine.value = achievements.value = null);
  [mine.value, achievements.value] = await Promise.all([
    $fetch<MyGameDTO>(`/api/games/${slug.value}`),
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
const sets = computed(() => achievements.value?.sets ?? []);
const owned = computed(() => mine.value?.mine ?? null);
const figures = computed(() => {
  if (!mine.value) return [];
  const { friends } = mine.value;
  const progress = owned.value?.achievements;
  return [
    owned.value && {
      value: t("games.playtimeShort", { h: hours(owned.value.playtimeMinutes) }),
      label: t("hub.figures.time"),
    },
    progress && {
      value: t("achievements.count", { n: progress.unlocked, total: progress.total }),
      label: t("games.unlocked"),
    },
    friends.length > 0 && {
      value: String(friends.length),
      label: t("games.friendsPlay", friends.length),
    },
  ].filter((figure) => !!figure);
});
const menu = computed(() => [
  [
    {
      label: t("library.addPlatform"),
      icon: "i-lucide-plus",
      onSelect: () => void (adding.value = true),
    },
    {
      label: t(mine.value?.muted ? "games.unmute" : "games.mute"),
      icon: mine.value?.muted ? "i-lucide-bell" : "i-lucide-bell-off",
      onSelect: () => void toggleMute(),
    },
  ],
]);
/** Sans succès, les amis et les parties prennent la place du milieu */
const centered = computed(() => !sets.value.length);
const facts = computed(() => {
  const { value } = game;
  if (!value) return "";
  const players = value.maxPlayers
    ? t("games.players", { n: value.maxPlayers })
    : value.multiplayer === false
      ? t("games.solo")
      : null;
  return [value.releaseYear, ...value.genres.slice(0, 3), players].filter(Boolean).join(", ");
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
  <article v-if="game" class="grid grid-cols-1 gap-6 pb-8 md:pt-6">
    <BackLink
      v-if="store.me?.username"
      :to="`/u/${rival ?? store.me.username}`"
      :label="rival ? `@${rival}` : $t('hub.back')"
    />
    <header
      class="flex flex-col gap-5 rounded-lg p-5 text-white sm:flex-row sm:gap-7 sm:p-7"
      :style="{ backgroundColor: tintOf(game.name) }"
    >
      <GameCover
        class="w-28 shrink-0 self-start sm:w-44"
        :name="game.name"
        :cover-url="game.coverUrl"
      />
      <div class="flex min-w-0 grow flex-col justify-between gap-5">
        <div>
          <h1 class="text-5xl leading-none font-semibold break-words uppercase lg:text-7xl">
            {{ game.name }}
          </h1>
          <p class="mt-3 font-medium">
            <template v-if="owned?.lastPlayedAt">
              {{ $t("games.lastPlayed", { date: ago(owned.lastPlayedAt) }) }}
            </template>
            <template v-else>{{ facts }}</template>
          </p>
          <FinishedText v-if="owned" class="mt-1 text-white!" :game="owned" />
        </div>
        <dl v-if="figures.length" class="flex flex-wrap gap-x-10 gap-y-3">
          <div v-for="figure in figures" :key="figure.label" class="flex flex-col-reverse">
            <dt>{{ figure.label }}</dt>
            <dd class="font-display text-3xl leading-tight font-semibold tabular-nums">
              {{ figure.value }}
            </dd>
          </div>
        </dl>
        <div class="flex flex-wrap gap-2.5">
          <template v-if="store.me?.username">
            <UButton
              size="lg"
              :class="ON_TINT"
              icon="i-lucide-chevrons-up"
              :label="$t('call.new')"
              @click="start({ game })"
            />
            <UButton
              size="lg"
              :class="ON_TINT"
              icon="i-lucide-calendar-plus"
              :label="$t('games.plan')"
              @click="plan({ game })"
            />
            <FinishedButton
              v-if="owned"
              size="lg"
              :class="ON_TINT"
              :game="owned"
              @changed="loadMine"
            />
            <UButton
              v-else-if="mine"
              size="lg"
              :class="ON_TINT"
              icon="i-lucide-plus"
              :label="$t('library.addThis')"
              @click="adding = true"
            />
            <UDropdownMenu v-if="mine" :items="menu" :content="{ align: 'end' }">
              <UButton
                size="lg"
                :class="ON_TINT"
                icon="i-lucide-ellipsis"
                :aria-label="$t('common.more')"
              />
            </UDropdownMenu>
          </template>
          <UButton
            v-else
            size="lg"
            external
            :class="ON_TINT"
            :to="`/api/auth/login?returnTo=/g/${slug}`"
            :label="$t('landing.login')"
          />
        </div>
      </div>
      <!-- Écran large : le résumé occupe la droite du bandeau plutôt que la colonne -->
      <p
        v-if="!centered && game.summary"
        class="line-clamp-8 hidden max-w-2xl shrink-0 basis-2/5 self-center text-lg leading-relaxed 2xl:block"
      >
        {{ game.summary }}
      </p>
    </header>

    <div
      class="grid grid-cols-1 items-start gap-10 lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-12 2xl:grid-cols-[minmax(0,1fr)_24rem]"
    >
      <div class="grid grid-cols-1 gap-10">
        <AchievementList
          v-if="sets.length"
          :key="slug"
          :sets="sets"
          :friend="achievements?.friend ?? null"
          :friends="mine?.friends ?? []"
        />
        <template v-else>
          <p v-if="game.summary" class="max-w-prose text-lg leading-relaxed">{{ game.summary }}</p>
          <GameFriends
            v-if="mine?.friends.length"
            :game="game"
            :friends="mine.friends"
            :comparable="false"
          />
          <GamePlays v-if="mine?.journal.length" :entries="mine.journal" />
        </template>
      </div>
      <aside class="grid grid-cols-1 gap-10">
        <GameFriends
          v-if="!centered && mine?.friends.length"
          :game="game"
          :friends="mine.friends"
          :rival="rival"
          comparable
        />
        <GamePlays v-if="!centered && mine?.journal.length" :entries="mine.journal" />
        <section v-if="owned">
          <h2 class="pb-3 text-2xl font-semibold">{{ $t("games.myPlatforms") }}</h2>
          <ul class="grid gap-2">
            <li
              v-for="copy in owned.copies"
              :key="copy.platform"
              class="flex min-h-8 items-center gap-3"
            >
              <UIcon :name="platformIcon(copy.platform)" class="size-4 text-muted" />
              <span class="grow">
                {{ platformName(copy.platform) }}
                <span v-if="copy.missing" class="text-sm text-muted">
                  ({{ $t("library.missing") }})
                </span>
              </span>
              <span class="text-sm text-muted">
                {{ $t("games.playtimeShort", { h: hours(copy.playtimeMinutes) }) }}
              </span>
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
          <UButton
            class="mt-3"
            color="neutral"
            variant="outline"
            icon="i-lucide-plus"
            :label="$t('library.addPlatform')"
            @click="adding = true"
          />
        </section>
        <section>
          <h2 class="pb-3 text-2xl font-semibold">{{ $t("games.about") }}</h2>
          <div class="grid gap-3 text-muted">
            <p v-if="facts">{{ facts }}</p>
            <p v-if="game.platforms.length">{{ game.platforms.slice(0, 8).join(", ") }}</p>
            <p v-if="!centered && game.summary" class="leading-relaxed 2xl:hidden">
              {{ game.summary }}
            </p>
            <p class="text-sm">{{ $t("games.source") }}</p>
          </div>
        </section>
      </aside>
    </div>
    <ManualGameForm
      v-if="store.me?.username"
      v-model:open="adding"
      :initial-game="game"
      @saved="loadMine"
    />
  </article>
</template>
