<script setup lang="ts">
import { type LibraryEntry, type Platform, hasAllAchievements } from "#shared/types/api";
/** Bibliothèque avec recherche, filtre et tri. `compareWith` ouvre les fiches en comparaison. */
const props = defineProps<{
  entries: LibraryEntry[];
  compareWith?: string;
  /** Sa propre bibliothèque : les jeux peuvent être marqués terminés */
  editable?: boolean;
}>();
const emit = defineEmits<{ changed: [] }>();
const { t } = useI18n();
const { hours } = useFormat();
const { platformName, platformIcon } = usePlatforms();

const text = ref("");
const platform = ref<Platform | "all">("all");
const sort = ref<"playtime" | "recent" | "name" | "achievements">("recent");
const PROGRESS = ["all", "started", "finished", "completed", "untouched"] as const;
const progress = ref<(typeof PROGRESS)[number]>("all");
const isFinished = (entry: LibraryEntry) =>
  entry.finishedAt !== null || hasAllAchievements(entry.achievements);
const matches = (entry: LibraryEntry, wanted: (typeof PROGRESS)[number]) => {
  const launched = Boolean(entry.playtimeMinutes || entry.lastPlayedAt);
  if (wanted === "finished") return isFinished(entry);
  if (wanted === "completed") return hasAllAchievements(entry.achievements);
  if (wanted === "started") return launched && !isFinished(entry);
  if (wanted === "untouched") return !launched && !isFinished(entry);
  return true;
};
const onPlatform = (entry: LibraryEntry, wanted: Platform | "all") =>
  wanted === "all" || entry.copies.some((copy) => copy.platform === wanted);
const progressItems = computed(() =>
  PROGRESS.map((value) => ({
    value,
    label: t(`library.progress.${value}`),
    count: props.entries.filter(
      (entry) => matches(entry, value) && onPlatform(entry, platform.value),
    ).length,
  })),
);
const PAGE = 60;
const shown = ref(PAGE);
watch([text, platform, progress, sort], () => (shown.value = PAGE));

const platforms = computed(() => [
  ...new Set(props.entries.flatMap((entry) => entry.copies.map((copy) => copy.platform))),
]);
const platformItems = computed(() =>
  (["all", ...platforms.value] as const).map((value) => ({
    value,
    label: value === "all" ? t("library.allPlatforms") : platformName(value),
    count: props.entries.filter(
      (entry) => onPlatform(entry, value) && matches(entry, progress.value),
    ).length,
  })),
);
const sortItems = computed(() =>
  (["recent", "playtime", "achievements", "name"] as const).map((value) => ({
    value,
    label: t(`library.sort.${value}`),
  })),
);
const ratio = ({ achievements }: LibraryEntry) =>
  achievements ? achievements.unlocked / achievements.total : -1;
const visible = computed(() => {
  const needle = text.value.trim().toLowerCase();
  const found = props.entries.filter(
    (entry) =>
      entry.name.toLowerCase().includes(needle) &&
      matches(entry, progress.value) &&
      onPlatform(entry, platform.value),
  );
  return found.sort((a, b) => {
    if (sort.value === "name") return a.name.localeCompare(b.name, "fr");
    if (sort.value === "recent")
      return (
        (b.lastPlayedAt ?? "").localeCompare(a.lastPlayedAt ?? "") ||
        b.playtimeMinutes - a.playtimeMinutes
      );
    if (sort.value === "achievements") return ratio(b) - ratio(a);
    return b.playtimeMinutes - a.playtimeMinutes;
  });
});
</script>

<template>
  <div class="grid grid-cols-1 items-start gap-6 lg:grid-cols-[12rem_minmax(0,1fr)] lg:gap-8">
    <div class="grid grid-cols-1 gap-3 lg:gap-6">
      <FilterList v-model="progress" :title="$t('library.mine')" :items="progressItems" />
      <FilterList
        v-if="platforms.length > 1"
        v-model="platform"
        :title="$t('library.platform')"
        :items="platformItems"
      />
    </div>
    <div class="grid grid-cols-1 gap-5">
      <div class="flex gap-3">
        <UInput
          v-model="text"
          type="search"
          size="lg"
          icon="i-lucide-search"
          class="min-w-0 grow"
          :placeholder="$t('library.search', { n: entries.length }, entries.length)"
          :aria-label="$t('library.search', { n: entries.length }, entries.length)"
        />
        <USelect
          v-model="sort"
          size="lg"
          icon="i-lucide-arrow-down-wide-narrow"
          :items="sortItems"
          class="w-40 shrink-0 sm:w-48"
          :aria-label="$t('library.sortLabel')"
        />
      </div>
      <p v-if="!visible.length" class="text-muted">{{ $t("library.noMatch") }}</p>
      <div class="cover-grid">
        <GameTile
          v-for="game in visible.slice(0, shown)"
          :key="game.id"
          :game="game"
          :query="compareWith ? { with: compareWith } : undefined"
        >
          <p class="flex items-center gap-1.5 text-sm text-muted">
            <!-- Joué, mais sans temps connu : ne pas annoncer 0 h -->
            <span v-if="game.playtimeMinutes || !game.lastPlayedAt">{{
              $t("games.playtimeShort", { h: hours(game.playtimeMinutes) })
            }}</span>
            <UIcon
              v-for="copy in game.copies"
              :key="copy.platform"
              :name="platformIcon(copy.platform)"
              class="size-3.5"
              :aria-label="platformName(copy.platform)"
            />
          </p>
          <!-- Hauteur gardée sans succès. Les lignes facultatives viennent après, sans rien décaler. -->
          <div class="mt-1 h-7">
            <AchievementBar v-if="game.achievements" :progress="game.achievements" />
          </div>
          <FinishedText class="mt-1.5 text-sm" compact :game="game" />
          <p v-if="game.copies.every((copy) => copy.missing)" class="mt-1.5 text-sm text-muted">
            {{ $t("library.missing") }}
          </p>
          <template v-if="editable" #action>
            <FinishedButton
              class="absolute top-2 left-2 transition-opacity focus-visible:opacity-100 md:opacity-0 md:group-hover:opacity-100"
              compact
              :game="game"
              @changed="emit('changed')"
            />
          </template>
        </GameTile>
      </div>
      <UButton
        v-if="visible.length > shown"
        class="justify-self-center"
        color="neutral"
        variant="subtle"
        :label="$t('library.more')"
        @click="shown += PAGE"
      />
    </div>
  </div>
</template>
