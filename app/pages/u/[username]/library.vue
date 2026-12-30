<script setup lang="ts">
import type { LibraryEntry, LibraryHubDTO } from "#shared/types/api";
const route = useRoute();
const { t } = useI18n();
const errorText = useErrorText();
const { hours } = useFormat();
const { platformName, platformIcon } = usePlatforms();
const username = computed(() => String(route.params.username));
const {
  data: hub,
  error,
  refresh,
} = await useFetch<LibraryHubDTO>(
  () => `/api/players/${encodeURIComponent(username.value)}/library`,
);

const TABS = ["overview", "games", "achievements"] as const;
type Tab = (typeof TABS)[number];
/** Dans l'adresse : chaque onglet se partage et se retrouve avec « Précédent » */
const tab = computed<Tab>({
  get: () => TABS.find((value) => value === route.query.tab) ?? "overview",
  set: (value) =>
    void navigateTo({ query: value === "overview" ? {} : { tab: value } }, { replace: true }),
});
const tabs = computed(() =>
  TABS.map((value) => ({
    value,
    label: t(`hub.tabs.${value}`),
    ...(value === "games" ? { badge: hub.value?.stats.games } : {}),
  })),
);
const title = computed(() =>
  !hub.value || hub.value.isSelf
    ? t("hub.mine")
    : t("hub.title", { name: hub.value.player.displayName }),
);
useHead({ title: () => `${title.value} - Calltoarms` });
const compareWith = computed(() =>
  hub.value && !hub.value.isSelf ? hub.value.player.username : undefined,
);

const library = computed(() => hub.value?.library ?? []);
const lastPlayed = computed(() => {
  const now = hub.value?.presence?.state === "playing" ? hub.value.presence.game?.id : null;
  return library.value
    .filter((entry) => entry.lastPlayedAt || entry.id === now)
    .sort(
      (a, b) =>
        Number(b.id === now) - Number(a.id === now) ||
        (b.lastPlayedAt ?? "").localeCompare(a.lastPlayedAt ?? ""),
    )
    .slice(0, 7);
});
const ratio = ({ achievements }: LibraryEntry) =>
  achievements ? achievements.unlocked / achievements.total : 0;
const almost = computed(() =>
  library.value
    .filter((entry) => ratio(entry) >= 0.5 && ratio(entry) < 1)
    .sort((a, b) => ratio(b) - ratio(a))
    .slice(0, 4),
);
const mostPlayed = computed(() =>
  library.value.filter((entry) => entry.playtimeMinutes).slice(0, 5),
);
const hasHistory = computed(() => hub.value?.days.some((day) => day.minutes));

const adding = ref(false);
const journal = useTemplateRef("journal");
const feed = useTemplateRef("feed");
const reload = () =>
  Promise.all([refresh(), journal.value?.refresh(), feed.value?.refresh()].filter(Boolean));
useLiveRefresh(["library", "presence"], reload, () => hub.value?.player.id ?? "");
</script>

<template>
  <div class="grid gap-8 pb-8">
    <template v-if="error">
      <h1 class="text-4xl font-semibold">{{ $t("player.library") }}</h1>
      <p class="text-lg">{{ errorText(error) }}</p>
      <UButton
        class="justify-self-start"
        color="neutral"
        variant="subtle"
        :to="`/u/${username}`"
        :label="$t('hub.profile')"
      />
    </template>
    <template v-else-if="hub">
      <header class="flex flex-wrap items-center gap-x-5 gap-y-4">
        <NuxtLink :to="`/u/${hub.player.username}`" :aria-label="$t('hub.profile')">
          <UAvatar
            :src="hub.player.avatarUrl ?? undefined"
            :alt="hub.player.displayName"
            size="3xl"
          />
        </NuxtLink>
        <div class="min-w-0 grow">
          <h1 class="text-4xl font-semibold">{{ title }}</h1>
          <PresenceText v-if="hub.presence" class="mt-1" :presence="hub.presence" />
        </div>
        <div class="flex flex-wrap gap-2">
          <template v-if="hub.isSelf">
            <UButton
              color="neutral"
              variant="subtle"
              icon="i-lucide-plus"
              :label="$t('library.add')"
              @click="adding = true"
            />
            <UButton
              color="neutral"
              variant="ghost"
              to="/settings"
              icon="i-lucide-link"
              :label="$t('games.linkPlatforms')"
            />
          </template>
          <UButton
            v-else
            color="neutral"
            variant="subtle"
            icon="i-lucide-scale"
            :label="$t('compare.title')"
            :to="`/u/${hub.player.username}/compare`"
          />
        </div>
      </header>

      <p v-if="!library.length" class="text-lg text-muted">
        {{ $t(hub.isSelf ? "games.libraryEmpty" : "player.libraryEmpty") }}
      </p>
      <template v-else>
        <LibraryFigures
          :totals="hub.stats"
          :recent-minutes="hub.recentMinutes"
          :recent-since="hub.recentSince"
        />
        <UTabs v-model="tab" :items="tabs" :content="false" variant="link" />

        <div v-if="tab === 'overview'" class="grid gap-12">
          <LastPlayed
            v-if="lastPlayed[0]"
            :entry="lastPlayed[0]"
            :presence="hub.presence"
            :player="hub.player"
            :is-self="hub.isSelf"
          />
          <section v-if="lastPlayed.length > 1">
            <SectionHead :title="$t('hub.lastPlayed')">
              <UButton variant="link" :label="$t('hub.allGames')" @click="tab = 'games'" />
            </SectionHead>
            <GameShelf :games="lastPlayed.slice(1)" :compare-with="compareWith" />
          </section>

          <!-- Sur mobile, les derniers succès passent avant le journal -->
          <div class="grid gap-12 lg:grid-cols-[minmax(0,1fr)_20rem] lg:grid-rows-[auto_1fr]">
            <section v-if="hub.stats.recent.length" class="lg:col-start-2">
              <SectionHead :title="$t('stats.recent')">
                <UButton
                  variant="link"
                  :label="$t('hub.allAchievements')"
                  @click="tab = 'achievements'"
                />
              </SectionHead>
              <HighlightList :items="hub.stats.recent" by="recent" />
            </section>
            <div class="grid content-start gap-12 lg:col-start-1 lg:row-span-2 lg:row-start-1">
              <section>
                <SectionHead :title="$t('hub.activity')" />
                <PlayChart v-if="hasHistory" class="mt-8" :days="hub.days" />
                <p v-else class="text-muted">{{ $t("hub.activityEmpty") }}</p>
              </section>
              <section>
                <SectionHead :title="$t('hub.journal')" />
                <JournalFeed
                  ref="journal"
                  :key="hub.player.id"
                  :username="hub.player.username"
                  :is-self="hub.isSelf"
                />
              </section>
            </div>
            <aside class="grid content-start gap-10 lg:col-start-2">
              <section v-if="almost.length">
                <SectionHead :title="$t('hub.almost')" />
                <GameProgressList :games="almost" by="achievements" :compare-with="compareWith" />
              </section>
              <section v-if="mostPlayed.length">
                <SectionHead :title="$t('hub.mostPlayed')" />
                <GameProgressList :games="mostPlayed" by="playtime" :compare-with="compareWith" />
              </section>
              <section v-if="hub.stats.rarest.length">
                <SectionHead :title="$t('stats.rarest')" />
                <HighlightList :items="hub.stats.rarest" by="rarest" />
              </section>
              <section v-if="hub.stats.platforms.length > 1">
                <SectionHead :title="$t('hub.platforms')" />
                <ul class="grid gap-2">
                  <li
                    v-for="item in hub.stats.platforms"
                    :key="item.platform"
                    class="flex items-center gap-2"
                  >
                    <UIcon :name="platformIcon(item.platform)" class="size-4 text-muted" />
                    <span class="grow">{{ platformName(item.platform) }}</span>
                    <span class="text-sm text-muted">
                      {{ $t("stats.platform", { n: item.games, h: hours(item.playtimeMinutes) }) }}
                    </span>
                  </li>
                </ul>
              </section>
            </aside>
          </div>
        </div>
        <LibraryGrid
          v-else-if="tab === 'games'"
          :entries="library"
          :compare-with="compareWith"
          :editable="hub.isSelf"
          @changed="refresh"
        />
        <AchievementFeed v-else ref="feed" :username="hub.player.username" />
      </template>
      <ManualGameForm v-if="hub.isSelf" v-model:open="adding" @saved="refresh" />
    </template>
  </div>
</template>
