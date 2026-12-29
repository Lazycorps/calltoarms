<script setup lang="ts">
import type { CompareDTO, CompareSide } from "#shared/types/api";
const route = useRoute();
const { t } = useI18n();
const errorText = useErrorText();
const { hours, number } = useFormat();
const username = computed(() => String(route.params.username));
const { data, error } = await useFetch<CompareDTO>(
  () => `/api/players/${encodeURIComponent(username.value)}/compare`,
);
const rows = computed(() =>
  data.value
    ? (
        [
          ["stats.playtime", "playtimeMinutes"],
          ["stats.games", "games"],
          ["stats.unlocked", "unlocked"],
          ["stats.finished", "finished"],
          ["stats.completed", "completed"],
        ] as const
      ).map(([label, key]) => {
        const show = (value: number) =>
          key === "playtimeMinutes" ? t("games.playtimeShort", { h: hours(value) }) : number(value);
        return {
          label: t(label),
          mine: show(data.value!.mine[key]),
          theirs: show(data.value!.theirs[key]),
          lead: Math.sign(data.value!.mine[key] - data.value!.theirs[key]),
        };
      })
    : [],
);
const sides = (game: { mine: CompareSide; theirs: CompareSide }) => [
  { name: t("compare.you"), ...game.mine },
  { name: data.value!.player.displayName, ...game.theirs },
];
useHead({ title: () => `${t("compare.title")} - Calltoarms` });
</script>

<template>
  <div class="grid gap-8 pb-8">
    <UButton
      class="justify-self-start"
      :to="`/u/${username}/library`"
      color="neutral"
      variant="link"
      icon="i-lucide-arrow-left"
      :label="data?.player.displayName ?? $t('common.back')"
    />
    <p v-if="error" class="text-lg">{{ errorText(error) }}</p>
    <template v-else-if="data">
      <h1 class="text-4xl font-semibold">
        {{ $t("compare.with", { name: data.player.displayName }) }}
      </h1>
      <table class="w-full max-w-2xl table-fixed">
        <thead>
          <tr class="text-left text-muted">
            <td></td>
            <th scope="col" class="pb-2 font-medium">{{ $t("compare.you") }}</th>
            <th scope="col" class="truncate pb-2 font-medium">{{ data.player.displayName }}</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-default">
          <tr v-for="row in rows" :key="row.label">
            <th scope="row" class="py-2.5 pr-3 text-left font-normal text-muted">
              {{ row.label }}
            </th>
            <td
              class="font-display text-2xl font-semibold tabular-nums"
              :class="{ 'text-secondary': row.lead > 0 }"
            >
              {{ row.mine }}
            </td>
            <td
              class="font-display text-2xl font-semibold tabular-nums"
              :class="{ 'text-secondary': row.lead < 0 }"
            >
              {{ row.theirs }}
            </td>
          </tr>
        </tbody>
      </table>
      <section>
        <SectionHead :title="$t('compare.common', { n: data.games.length })" />
        <p v-if="!data.games.length" class="text-muted">{{ $t("games.commonNone") }}</p>
        <ul class="divide-y divide-default">
          <li v-for="row in data.games" :key="row.game.id">
            <NuxtLink
              :to="{ path: `/g/${row.game.slug}`, query: { with: username } }"
              class="flex items-center gap-4 py-3 hover:bg-muted"
            >
              <GameCover
                class="w-14 shrink-0"
                :name="row.game.name"
                :cover-url="row.game.coverUrl"
              />
              <div class="grid min-w-0 grow gap-2">
                <h3 class="truncate text-lg font-semibold">{{ row.game.name }}</h3>
                <div class="grid gap-x-6 gap-y-2 sm:grid-cols-2">
                  <div v-for="side in sides(row)" :key="side.name" class="min-w-0">
                    <AchievementBar
                      v-if="side.achievements"
                      :progress="side.achievements"
                      :label="`${side.name}, ${$t('games.playtimeShort', { h: hours(side.playtimeMinutes) })}`"
                    />
                    <p v-else class="truncate text-sm text-muted">
                      {{ side.name }},
                      {{ $t("games.playtimeShort", { h: hours(side.playtimeMinutes) }) }}
                    </p>
                  </div>
                </div>
              </div>
            </NuxtLink>
          </li>
        </ul>
      </section>
    </template>
  </div>
</template>
