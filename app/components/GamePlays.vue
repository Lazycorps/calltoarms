<script setup lang="ts">
import type { JournalEntry } from "#shared/types/api";
/** Ses derniers jours sur un jeu */
const props = defineProps<{ entries: JournalEntry[] }>();
const { t } = useI18n();
const { civilDay, hours } = useFormat();
const detail = (entry: JournalEntry) => {
  const unlocks =
    entry.unlocked === 1 && entry.achievements[0]
      ? entry.achievements[0].name
      : entry.unlocked
        ? t("hub.gained", { n: entry.unlocked }, entry.unlocked)
        : null;
  return [
    entry.minutes ? t("games.playtimeShort", { h: hours(entry.minutes) }) : null,
    unlocks,
    entry.finished ? t("library.finished") : null,
  ]
    .filter(Boolean)
    .join(", ");
};
const rows = computed(() =>
  props.entries.map((entry) => ({ day: entry.day, text: detail(entry) })),
);
</script>

<template>
  <section>
    <h2 class="pb-3 text-2xl font-semibold">{{ $t("games.plays") }}</h2>
    <ul class="grid gap-2">
      <li v-for="row in rows" :key="row.day" class="flex items-baseline justify-between gap-4">
        <span class="shrink-0">{{ civilDay(row.day, true) }}</span>
        <span class="truncate text-sm text-muted">{{ row.text }}</span>
      </li>
    </ul>
  </section>
</template>
