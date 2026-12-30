<script setup lang="ts">
import type { LibraryTotals } from "#shared/types/api";
const props = defineProps<{
  totals: LibraryTotals;
  recentMinutes?: number;
  recentSince?: string | null;
}>();
const { t } = useI18n();
const { hours, number, civilDay } = useFormat();
const time = (minutes: number) => t("games.playtimeShort", { h: hours(minutes) });
/** « le 29 déc. », « hier » ou « aujourd'hui » */
const since = (day: string) => {
  const date = civilDay(day, true);
  return /^\d/.test(date) ? t("stats.onDay", { date }) : date.toLowerCase();
};
const figures = computed(() => [
  { label: t("stats.playtime"), value: time(props.totals.playtimeMinutes) },
  ...(props.recentMinutes === undefined
    ? []
    : [
        {
          label: props.recentSince
            ? t("stats.measuredSince", { date: since(props.recentSince) })
            : t("stats.twoWeeks"),
          value: time(props.recentMinutes),
        },
      ]),
  { label: t("stats.games"), value: number(props.totals.games) },
  { label: t("stats.unlocked"), value: number(props.totals.unlocked) },
  { label: t("stats.finished"), value: number(props.totals.finished) },
  { label: t("stats.completed"), value: number(props.totals.completed) },
]);
</script>

<template>
  <dl class="grid grid-cols-2 gap-x-6 gap-y-4 sm:flex sm:flex-wrap sm:gap-x-12">
    <div v-for="figure in figures" :key="figure.label" class="flex flex-col-reverse justify-end">
      <dt class="text-muted">{{ figure.label }}</dt>
      <dd class="font-display text-3xl font-semibold tabular-nums">{{ figure.value }}</dd>
    </div>
  </dl>
</template>
