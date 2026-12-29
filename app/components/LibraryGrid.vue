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
const sort = ref<"playtime" | "recent" | "name" | "achievements">("playtime");
const PROGRESS = ["all", "started", "finished", "completed", "untouched"] as const;
const progress = ref<(typeof PROGRESS)[number]>("all");
const progressItems = computed(() =>
  PROGRESS.map((value) => ({ value, label: t(`library.progress.${value}`) })),
);
const isFinished = (entry: LibraryEntry) =>
  entry.finishedAt !== null || hasAllAchievements(entry.achievements);
const matches = (entry: LibraryEntry) => {
  const launched = Boolean(entry.playtimeMinutes || entry.lastPlayedAt);
  if (progress.value === "finished") return isFinished(entry);
  if (progress.value === "completed") return hasAllAchievements(entry.achievements);
  if (progress.value === "started") return launched && !isFinished(entry);
  if (progress.value === "untouched") return !launched && !isFinished(entry);
  return true;
};
const PAGE = 60;
const shown = ref(PAGE);
watch([text, platform, progress, sort], () => (shown.value = PAGE));

const platforms = computed(() => [
  ...new Set(props.entries.flatMap((entry) => entry.copies.map((copy) => copy.platform))),
]);
const platformItems = computed(() => [
  { value: "all" as const, label: t("library.allPlatforms") },
  ...platforms.value.map((value) => ({
    value,
    label: platformName(value),
    icon: platformIcon(value),
  })),
]);
const sortItems = computed(() =>
  (["playtime", "recent", "achievements", "name"] as const).map((value) => ({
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
      matches(entry) &&
      (platform.value === "all" || entry.copies.some((copy) => copy.platform === platform.value)),
  );
  return found.sort((a, b) => {
    if (sort.value === "name") return a.name.localeCompare(b.name, "fr");
    if (sort.value === "recent") return (b.lastPlayedAt ?? "").localeCompare(a.lastPlayedAt ?? "");
    if (sort.value === "achievements") return ratio(b) - ratio(a);
    return b.playtimeMinutes - a.playtimeMinutes;
  });
});
</script>

<template>
  <div class="grid gap-5">
    <div class="flex flex-wrap gap-3">
      <UInput
        v-model="text"
        type="search"
        icon="i-lucide-search"
        class="min-w-48 grow sm:max-w-xs"
        :placeholder="$t('library.filter')"
        :aria-label="$t('library.filter')"
      />
      <USelect
        v-if="platforms.length > 1"
        v-model="platform"
        :items="platformItems"
        class="w-44"
        :aria-label="$t('library.platform')"
      />
      <USelect
        v-model="progress"
        :items="progressItems"
        class="w-44"
        :aria-label="$t('library.progressLabel')"
      />
      <USelect
        v-model="sort"
        :items="sortItems"
        class="w-44"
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
          <span>{{ $t("games.playtimeShort", { h: hours(game.playtimeMinutes) }) }}</span>
          <UIcon
            v-for="copy in game.copies"
            :key="copy.platform"
            :name="platformIcon(copy.platform)"
            class="size-3.5"
            :aria-label="platformName(copy.platform)"
          />
        </p>
        <p v-if="game.copies.every((copy) => copy.missing)" class="text-sm text-muted">
          {{ $t("library.missing") }}
        </p>
        <FinishedText class="text-sm" :game="game" />
        <AchievementBar v-if="game.achievements" class="mt-1" :progress="game.achievements" />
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
</template>
