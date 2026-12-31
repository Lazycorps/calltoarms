<script setup lang="ts">
import type { FriendWeekDTO } from "#shared/types/api";
/** Sept derniers jours : quels jeux chaque ami a lancés, jour par jour */
const props = defineProps<{ days: string[]; friends: FriendWeekDTO[] }>();
const { t } = useI18n();
const { hours, civilDay } = useFormat();
const TOP = 5;
/** Jeux affichés par jour : empilés sur mobile, côte à côte dès que la largeur le permet */
const MAX_COVERS = 6;
const all = ref(false);
const shown = computed(() => (all.value ? props.friends : props.friends.slice(0, TOP)));
const weekday = (day: string) =>
  new Intl.DateTimeFormat("fr", { timeZone: "UTC", weekday: "short" }).format(new Date(day));
const summary = (week: FriendWeekDTO) => {
  const parts = [
    week.minutes ? t("games.playtimeShort", { h: hours(week.minutes) }) : null,
    week.finished[0]
      ? t("home.weekFinished", { game: week.finished[0].name })
      : week.unlocked
        ? t("hub.gained", { n: week.unlocked }, week.unlocked)
        : null,
  ].filter(Boolean);
  if (parts.length) return parts.join(", ");
  const games = new Set(week.days.flat().map((game) => game.id)).size;
  return t("home.weekGames", { n: games }, games);
};
</script>

<template>
  <section>
    <SectionHead :title="$t('home.week')" />
    <div class="grid grid-cols-7 pb-2 md:pl-52 text-center text-sm text-muted" aria-hidden="true">
      <span
        v-for="(day, index) in days"
        :key="day"
        :class="
          index === days.length - 1 ? 'font-medium text-highlighted' : 'first-letter:uppercase'
        "
      >
        {{ index === days.length - 1 ? $t("home.today") : weekday(day) }}
      </span>
    </div>
    <ul class="divide-y divide-default border-y border-default">
      <li
        v-for="week in shown"
        :key="week.player.id"
        class="grid gap-2.5 py-3 md:grid-cols-[13rem_minmax(0,1fr)] md:gap-0"
      >
        <NuxtLink :to="`/u/${week.player.username}`" class="group flex min-w-0 items-center gap-3">
          <PlayerAvatar :player="week.player" />
          <span class="min-w-0 md:pr-4">
            <span class="block truncate font-semibold group-hover:underline">
              {{ week.player.displayName }}
            </span>
            <span class="line-clamp-2 text-sm text-muted">{{ summary(week) }}</span>
          </span>
        </NuxtLink>
        <ol class="grid grid-cols-7">
          <li
            v-for="(games, index) in week.days"
            :key="days[index]"
            class="flex flex-wrap content-start items-center justify-center gap-1.5 px-0.5"
            :aria-label="civilDay(days[index]!)"
          >
            <UTooltip v-for="game in games.slice(0, MAX_COVERS)" :key="game.id" :text="game.name">
              <NuxtLink
                :to="{ path: `/g/${game.slug}`, query: { with: week.player.username } }"
                class="block w-9 rounded-md xl:w-11 hover:brightness-125 focus-visible:outline-2 focus-visible:outline-primary"
                :aria-label="game.name"
              >
                <GameCover :name="game.name" :cover-url="game.coverUrl" />
              </NuxtLink>
            </UTooltip>
            <UTooltip
              v-if="games.length > MAX_COVERS"
              :text="
                games
                  .slice(MAX_COVERS)
                  .map((game) => game.name)
                  .join(', ')
              "
            >
              <span class="text-xs text-muted" tabindex="0">+{{ games.length - MAX_COVERS }}</span>
            </UTooltip>
            <span v-if="!games.length" class="grid h-12 place-items-center" aria-hidden="true">
              <span class="size-1 rounded-full bg-accented" />
            </span>
          </li>
        </ol>
      </li>
    </ul>
    <UButton
      v-if="friends.length > shown.length"
      class="mt-3"
      color="neutral"
      variant="outline"
      icon="i-lucide-chevron-down"
      :label="$t('home.weekMore', { n: friends.length - TOP }, friends.length - TOP)"
      @click="all = true"
    />
  </section>
</template>
