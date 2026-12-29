<script setup lang="ts">
import type { PlayDay } from "#shared/types/api";
/** Temps joué par jour. Une seule série : pas de légende, le titre de la section suffit. */
const props = defineProps<{ days: PlayDay[] }>();
const { hours, civilDay } = useFormat();
const { t } = useI18n();
const STEPS = [1, 2, 4, 6, 8, 12, 16, 24];
const top = computed(() => {
  const most = Math.max(...props.days.map((day) => day.minutes)) / 60;
  return STEPS.find((step) => step >= most) ?? 24;
});
const active = ref<number | null>(null);
const shown = computed(() => (active.value === null ? null : props.days[active.value]!));
const time = (day: PlayDay) => t("games.playtimeShort", { h: hours(day.minutes) });
const ticks = computed(() => [0, Math.floor(props.days.length / 2), props.days.length - 1]);
</script>

<template>
  <figure>
    <div class="relative" @pointerleave="active = null">
      <p
        v-if="shown"
        class="pointer-events-none absolute bottom-full z-10 mb-1 rounded-md bg-elevated px-2.5 py-1.5 text-sm whitespace-nowrap"
        :style="{
          left: `${((active! + 0.5) / days.length) * 100}%`,
          transform: `translateX(-${(active! / days.length) * 100}%)`,
        }"
        aria-hidden="true"
      >
        <span class="font-semibold">{{ time(shown) }}</span>
        <span class="text-muted"> {{ civilDay(shown.day) }}</span>
      </p>
      <div class="relative h-32 border-b border-accented" aria-hidden="true">
        <div class="absolute inset-x-0 top-0 border-t border-default" />
        <span class="absolute top-1 right-0 text-xs text-muted">
          {{ $t("games.playtimeShort", { h: top }) }}
        </span>
        <div class="relative flex h-full">
          <!-- Toute la colonne réagit, pas seulement la barre -->
          <div
            v-for="(day, index) in days"
            :key="day.day"
            class="flex h-full flex-1 items-end px-px"
            @pointerenter="active = index"
            @pointerdown="active = index"
          >
            <div
              v-if="day.minutes"
              class="mx-auto w-full max-w-6 rounded-t-sm bg-secondary"
              :class="{ 'opacity-50': active !== null && active !== index }"
              :style="{ height: `max(2px, ${(day.minutes / 60 / top) * 100}%)` }"
            />
          </div>
        </div>
      </div>
      <div class="mt-1.5 flex justify-between text-xs text-muted" aria-hidden="true">
        <span v-for="index in ticks" :key="index">{{ civilDay(days[index]!.day, true) }}</span>
      </div>
    </div>
    <table class="sr-only">
      <caption>
        {{ $t("hub.activity") }}
      </caption>
      <tbody>
        <tr v-for="day in days.filter((item) => item.minutes)" :key="day.day">
          <th scope="row">{{ civilDay(day.day) }}</th>
          <td>{{ time(day) }}</td>
        </tr>
      </tbody>
    </table>
  </figure>
</template>
