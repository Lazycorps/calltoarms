<script setup lang="ts">
import type {
  ArrivalsDTO,
  FriendPlayDTO,
  GameCard,
  HomeActivityDTO,
  SessionDTO,
} from "#shared/types/api";
import { dayIn } from "#shared/utils/time";
/** Quoi de neuf chez les amis et dans les communautés, avec un geste par ligne */
const props = defineProps<{ activity: HomeActivityDTO }>();
const { t } = useI18n();
const live = useLiveStore();
const { start } = useCompose();
const { timeZone, civilDay, hours, dateTime } = useFormat();

type Item = {
  key: string;
  /** Jour civil, puis rang dans la journée */
  day: string;
  source: "friends" | "communities";
  game: GameCard | null;
} & (
  | { kind: "play"; play: FriendPlayDTO }
  | { kind: "session"; session: SessionDTO }
  | { kind: "arrivals"; arrivals: ArrivalsDTO }
);
const dayOf = (iso: string) => dayIn(new Date(iso), timeZone.value);
const items = computed<Item[]>(() => {
  const since = props.activity.days[0]!;
  return [
    ...live.sessions
      .filter((session) => !session.isHost && dayOf(session.createdAt) >= since)
      .map((session) => ({
        kind: "session" as const,
        key: `session-${session.id}`,
        day: dayOf(session.createdAt),
        source: session.community ? ("communities" as const) : ("friends" as const),
        game: session.game,
        session,
      })),
    ...props.activity.arrivals.map((arrivals) => ({
      kind: "arrivals" as const,
      key: `arrivals-${arrivals.community.slug}`,
      day: dayOf(arrivals.at),
      source: "communities" as const,
      game: arrivals.game,
      arrivals,
    })),
    ...props.activity.plays.map((play) => ({
      kind: "play" as const,
      key: `play-${play.player.id}-${play.game.id}`,
      day: play.day,
      source: "friends" as const,
      game: play.game,
      play,
    })),
  ].sort((a, b) => b.day.localeCompare(a.day));
});

const source = ref<"all" | "friends" | "communities">("all");
const sources = computed(() =>
  (["all", "friends", "communities"] as const).map((value) => ({
    value,
    label: t(`feed.${value}`),
  })),
);
const PAGE = 6;
const count = ref(PAGE);
watch(source, () => (count.value = PAGE));
const kept = computed(() =>
  items.value.filter((item) => source.value === "all" || item.source === source.value),
);

/** Un titre par jour, du plus récent au plus ancien */
const groups = computed(() =>
  [...Map.groupBy(kept.value.slice(0, count.value), (item) => item.day)].map(([day, list]) => ({
    day,
    rows: list.map((item) => ({ item, ...card(item) })),
  })),
);
const names = ({ players }: ArrivalsDTO) =>
  players.length > 3
    ? t("feed.newMembers", { n: players.length })
    : new Intl.ListFormat("fr").format(players.map((player) => player.displayName));
/** Titre, précision et lien d'une ligne ; l'ami ou le groupe est nommé à part */
function card(item: Item) {
  if (item.kind === "arrivals")
    return {
      title: names(item.arrivals),
      detail: t("feed.joined", item.arrivals.players.length),
      to: `/communities/${item.arrivals.community.slug}`,
    };
  if (item.kind === "session") {
    const { id, title, startsAt, slots } = item.session;
    return {
      title,
      detail: startsAt
        ? t("feed.planned", { date: dateTime(startsAt) })
        : t("community.voting", { n: slots.length }, slots.length),
      to: `/sessions/${id}`,
    };
  }
  const { game, minutes, unlocked, achievement } = item.play;
  const parts = [
    minutes ? t("feed.hours", { h: hours(minutes) }) : null,
    achievement
      ? t("feed.gotOne", { name: achievement })
      : unlocked
        ? t("hub.gained", { n: unlocked }, unlocked)
        : null,
  ].filter(Boolean);
  return {
    title: game.name,
    detail: parts.join(", ") || t("feed.played"),
    to: `/g/${game.slug}`,
  };
}
</script>

<template>
  <section>
    <div class="flex flex-wrap items-center justify-between gap-3 pb-4">
      <h2 class="text-2xl font-semibold">{{ $t("feed.title") }}</h2>
      <FilterPills v-model="source" :label="$t('feed.title')" :items="sources" />
    </div>
    <p v-if="!kept.length" class="text-muted">{{ $t("feed.empty") }}</p>
    <div class="grid grid-cols-1 gap-6">
      <section v-for="group in groups" :key="group.day">
        <h3 class="pb-2 font-semibold text-muted">{{ civilDay(group.day) }}</h3>
        <ul class="divide-y divide-default border-y border-default">
          <li
            v-for="{ item, title, detail, to } in group.rows"
            :key="item.key"
            class="grid grid-cols-[3rem_minmax(0,1fr)] items-start gap-x-4 gap-y-2 py-3"
          >
            <NuxtLink v-if="item.game" :to="to" tabindex="-1" aria-hidden="true">
              <GameCover :name="item.game.name" :cover-url="item.game.coverUrl" />
            </NuxtLink>
            <CommunityBadge
              v-else-if="item.kind === 'arrivals'"
              class="justify-self-center"
              :community="item.arrivals.community"
            />
            <div class="min-w-0">
              <p class="flex min-w-0 items-center gap-2 text-sm">
                <template v-if="item.kind === 'play'">
                  <PlayerAvatar :player="item.play.player" size="xs" />
                  <NuxtLink
                    :to="`/u/${item.play.player.username}`"
                    class="truncate font-medium hover:underline"
                  >
                    {{ item.play.player.displayName }}
                  </NuxtLink>
                </template>
                <template v-else-if="item.kind === 'session' && !item.session.community">
                  <PlayerAvatar :player="item.session.host" size="xs" />
                  <span class="truncate font-medium">{{ item.session.host.displayName }}</span>
                </template>
                <template v-else>
                  <CommunityBadge
                    class="size-6! text-xs!"
                    :community="
                      item.kind === 'session' ? item.session.community! : item.arrivals.community
                    "
                  />
                  <span class="truncate font-medium">{{
                    item.kind === "session"
                      ? item.session.community!.name
                      : item.arrivals.community.name
                  }}</span>
                </template>
              </p>
              <div class="min-w-0">
                <h4 class="truncate text-lg leading-snug font-semibold">
                  <NuxtLink :to="to" class="hover:underline">{{ title }}</NuxtLink>
                </h4>
                <p
                  v-if="item.kind === 'play' && item.play.finished"
                  class="flex items-center gap-1.5 font-medium text-secondary"
                >
                  <UIcon name="i-lucide-flag" class="size-4 shrink-0" />{{ $t("feed.finished") }}
                </p>
                <p v-else class="truncate text-muted">{{ detail }}</p>
              </div>
            </div>
            <div class="col-start-2">
              <UButton
                v-if="item.kind === 'play' && item.play.finished && item.play.mine !== null"
                color="neutral"
                variant="subtle"
                icon="i-lucide-scale"
                :label="$t('feed.compare')"
                :to="{ path: to, query: { with: item.play.player.username } }"
              />
              <UButton
                v-else-if="item.kind === 'play'"
                color="neutral"
                variant="subtle"
                icon="i-lucide-chevrons-up"
                :label="$t('feed.playWith', { name: item.play.player.displayName })"
                @click="start({ game: item.play.game, friendIds: [item.play.player.id] })"
              />
              <UButton
                v-else
                color="neutral"
                variant="subtle"
                :icon="
                  item.kind === 'arrivals' ? 'i-lucide-messages-square' : 'i-lucide-calendar-days'
                "
                :label="
                  $t(
                    item.kind === 'arrivals'
                      ? 'community.open'
                      : item.session.startsAt
                        ? 'feed.seeSession'
                        : 'feed.answer',
                  )
                "
                :to="to"
              />
            </div>
          </li>
        </ul>
      </section>
    </div>
    <UButton
      v-if="kept.length > count"
      class="mt-4"
      color="neutral"
      variant="outline"
      icon="i-lucide-chevron-down"
      :label="$t('library.more')"
      @click="count += PAGE"
    />
  </section>
</template>
