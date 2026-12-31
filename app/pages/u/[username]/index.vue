<script setup lang="ts">
import type { LibraryEntry, LibraryHubDTO, PlayerProfileDTO } from "#shared/types/api";
definePageMeta({ shell: "full" });
const route = useRoute();
const { t } = useI18n();
const base = computed(() => `/api/players/${encodeURIComponent(String(route.params.username))}`);
const { data: player, error, refresh } = await useFetch<PlayerProfileDTO>(base);
if (error.value) throw createError({ statusCode: 404, fatal: true });
/** Seulement si le joueur montre sa bibliothèque : le serveur refuserait sinon */
const hub = ref<LibraryHubDTO | null>(null);
const failed = ref(false);
async function loadHub() {
  if (!player.value?.seesLibrary) return void (hub.value = null);
  try {
    hub.value = await $fetch<LibraryHubDTO>(`${base.value}/library`);
    failed.value = false;
  } catch {
    failed.value = !hub.value;
  }
}
await loadHub();

const isSelf = computed(() => player.value?.relation === "self");
const compareWith = computed(() =>
  player.value && !isSelf.value ? player.value.username : undefined,
);
const library = computed(() => hub.value?.library ?? []);
const byDate = computed(() =>
  library.value
    .filter((entry) => entry.lastPlayedAt)
    .sort((a, b) => b.lastPlayedAt!.localeCompare(a.lastPlayedAt!)),
);
const lastPlayed = computed(() => {
  const now = hub.value?.presence?.state === "playing" ? hub.value.presence.game?.id : null;
  return library.value.find((entry) => entry.id === now) ?? byDate.value[0];
});
/** Les suivants : le dernier jeu est déjà montré en grand */
const recent = computed(() =>
  byDate.value.filter((entry) => entry.id !== lastPlayed.value?.id).slice(0, 3),
);
/** Vide à moins de trois jeux : pas de podium incomplet */
const podium = computed(() => {
  const played = library.value
    .filter((entry) => entry.playtimeMinutes > 0)
    .sort((a, b) => b.playtimeMinutes - a.playtimeMinutes);
  return played.length < 3 ? [] : played.slice(0, 3);
});
const ratio = ({ achievements }: LibraryEntry) =>
  achievements ? achievements.unlocked / achievements.total : 0;
const almost = computed(() =>
  library.value
    .filter((entry) => ratio(entry) >= 0.5 && ratio(entry) < 1)
    .sort((a, b) => ratio(b) - ratio(a))
    .slice(0, 3),
);

const adding = ref(false);
const journal = useTemplateRef("journal");
const reload = async () => {
  await refresh();
  await Promise.all([loadHub(), journal.value?.refresh()]);
};
useLiveRefresh(["friends", "presence"], reload);
useLiveRefresh(["library"], reload, () => player.value?.id ?? "");
useHead({
  title: () => `${isSelf.value ? t("nav.me") : (player.value?.displayName ?? "")} - Calltoarms`,
});
</script>

<template>
  <div v-if="player" class="grid grid-cols-1 gap-8 pb-8 md:pt-6">
    <ProfileHead
      :player="player"
      :totals="library.length ? hub?.stats : undefined"
      @changed="reload"
      @add="adding = true"
    />
    <p v-if="player.bio" class="max-w-prose whitespace-pre-line">{{ player.bio }}</p>

    <p v-if="!player.seesLibrary" class="text-muted">{{ $t("player.libraryHidden") }}</p>
    <div v-else-if="failed" class="grid justify-items-start gap-3">
      <p>{{ $t("common.loadFailed") }}</p>
      <UButton variant="subtle" :label="$t('common.retry')" @click="loadHub" />
    </div>
    <div v-else-if="hub && !library.length" class="grid justify-items-start gap-4">
      <p class="text-lg text-muted">
        {{ $t(isSelf ? "games.libraryEmpty" : "player.libraryEmpty") }}
      </p>
      <UButton
        v-if="isSelf"
        to="/settings"
        icon="i-lucide-link"
        :label="$t('games.linkPlatforms')"
      />
    </div>
    <template v-else-if="hub">
      <div
        v-if="lastPlayed || podium.length || almost.length"
        class="flex flex-col gap-8 rounded-lg bg-muted p-5 lg:flex-row lg:flex-wrap lg:gap-x-12 lg:p-6"
      >
        <div
          v-if="lastPlayed"
          class="grid min-w-0 content-between gap-6 lg:basis-full xl:flex-[1.5]"
        >
          <LastPlayed
            :entry="lastPlayed"
            :presence="hub.presence"
            :player="player"
            :is-self="isSelf"
          />
          <section v-if="recent.length">
            <h2 class="mb-3 text-xl font-semibold">{{ $t("hub.recent") }}</h2>
            <RecentGames :games="recent" :compare-with="compareWith" />
          </section>
        </div>
        <section v-if="podium.length" class="flex min-w-0 flex-col lg:flex-1">
          <h2 class="mb-4 text-2xl font-semibold">{{ $t("hub.podium") }}</h2>
          <GamePodium class="mt-auto w-full" :games="podium" :compare-with="compareWith" />
        </section>
        <section v-if="almost.length" class="min-w-0 lg:flex-1">
          <h2 class="mb-4 text-2xl font-semibold">{{ $t("hub.almost") }}</h2>
          <GameProgressList :games="almost" :compare-with="compareWith" />
        </section>
      </div>

      <WowCard v-if="hub.wow.length" :characters="hub.wow" />

      <div
        class="grid grid-cols-1 gap-10 xl:grid-cols-[minmax(0,1fr)_18rem] 2xl:grid-cols-[minmax(0,1fr)_24rem]"
      >
        <LibraryGrid
          :entries="library"
          :compare-with="compareWith"
          :editable="isSelf"
          @changed="loadHub"
        />
        <aside>
          <SectionHead :title="$t('hub.journal')" />
          <JournalFeed
            ref="journal"
            :key="player.id"
            compact
            :username="player.username"
            :is-self="isSelf"
          />
        </aside>
      </div>
    </template>
    <ManualGameForm v-if="isSelf" v-model:open="adding" @saved="loadHub" />
  </div>
</template>
