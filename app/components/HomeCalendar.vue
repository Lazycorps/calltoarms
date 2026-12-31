<script setup lang="ts">
import type { SessionDTO } from "#shared/types/api";
import { dayIn } from "#shared/utils/time";
/** Sept prochains jours : sessions fixées et dates en vote. Sur mobile, seuls les jours remplis. */
const live = useLiveStore();
const { timeZone, time, dateTime } = useFormat();
const now = useClock(60_000);
const DAYS = 7;

interface Entry {
  key: string;
  session: SessionDTO;
  at: string;
  /** Date encore soumise au vote */
  voting: boolean;
}
const entries = computed<Entry[]>(() =>
  live.sessions
    .flatMap((session) =>
      session.startsAt
        ? [{ key: session.id, session, at: session.startsAt, voting: false }]
        : session.slots
            .filter((slot) => Date.parse(slot.startsAt) > now.value)
            .map((slot) => ({ key: slot.id, session, at: slot.startsAt, voting: true })),
    )
    .sort((a, b) => a.at.localeCompare(b.at)),
);
const label = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("fr", { timeZone: "UTC", ...options }).format(new Date(day));
const days = computed(() => {
  const today = dayIn(new Date(now.value), timeZone.value);
  return Array.from({ length: DAYS }, (_, index) => {
    const day = new Date(Date.parse(today) + index * 86_400_000).toISOString().slice(0, 10);
    return {
      day,
      isToday: index === 0,
      // Une session déjà commencée reste sur aujourd'hui
      entries: entries.value.filter(({ at }) => {
        const date = dayIn(new Date(at), timeZone.value);
        return date === day || (index === 0 && date < day);
      }),
    };
  });
});
/** Au-delà de la semaine affichée : une ligne par session, à sa première date */
const later = computed(() => {
  const last = days.value.at(-1)!.day;
  const shown = new Set<string>();
  return entries.value.filter(({ at, session }) => {
    if (dayIn(new Date(at), timeZone.value) <= last || shown.has(session.id)) return false;
    return Boolean(shown.add(session.id));
  });
});

const { plan } = useCompose();
</script>

<template>
  <section>
    <SectionHead :title="$t('home.sessions')">
      <div class="flex items-center gap-3">
        <ULink
          to="/sessions"
          class="font-medium max-md:hidden text-primary underline underline-offset-2"
        >
          {{ $t("home.allSessions") }}
        </ULink>
        <UButton
          color="neutral"
          variant="subtle"
          icon="i-lucide-calendar-plus"
          :label="$t('games.plan')"
          @click="plan()"
        />
      </div>
    </SectionHead>
    <ol class="grid grid-cols-1 gap-2 md:grid-cols-7">
      <li
        v-for="item in days"
        :key="item.day"
        class="group flex gap-3 rounded-lg bg-muted p-2.5 md:min-h-36 md:flex-col md:gap-2"
        :class="{ 'max-md:hidden': !item.entries.length }"
      >
        <div class="flex w-12 shrink-0 flex-col items-center md:w-full md:flex-row md:gap-1.5">
          <span class="text-sm text-muted first-letter:uppercase">
            {{ item.isToday ? $t("home.today") : label(item.day, { weekday: "short" }) }}
          </span>
          <span
            class="font-display text-lg leading-tight font-semibold"
            :class="{ 'text-primary': item.isToday }"
          >
            {{ label(item.day, { day: "numeric" }) }}
          </span>
          <UButton
            class="ml-auto transition-opacity focus-visible:opacity-100 max-md:hidden md:opacity-0 md:group-hover:opacity-100"
            size="xs"
            color="neutral"
            variant="ghost"
            icon="i-lucide-plus"
            :aria-label="
              $t('home.planOn', {
                day: label(item.day, { weekday: 'long', day: 'numeric', month: 'long' }),
              })
            "
            @click="plan({ day: item.day })"
          />
        </div>
        <ul v-if="item.entries.length" class="grid min-w-0 grow grid-cols-1 content-start gap-2">
          <li v-for="{ key, session, at, voting } in item.entries" :key="key">
            <NuxtLink
              :to="`/sessions/${session.id}`"
              class="block rounded-md border px-2.5 py-2 hover:brightness-125 focus-visible:outline-2 focus-visible:outline-primary"
              :class="voting ? 'border-dashed border-accented' : 'border-transparent text-white'"
              :style="voting ? undefined : { backgroundColor: tintOf(session.game.name) }"
            >
              <span class="block text-sm font-medium tabular-nums">{{ time(at) }}</span>
              <span class="line-clamp-2 leading-snug font-semibold break-words">
                {{ session.title }}
              </span>
              <span class="mt-0.5 block truncate text-sm" :class="{ 'text-muted': voting }">
                {{ voting ? $t("home.inVote") : session.game.name }}
              </span>
            </NuxtLink>
          </li>
        </ul>
      </li>
    </ol>
    <p v-if="live.ready && !live.sessions.length" class="text-muted md:mt-3">
      {{ $t("home.noSessions") }}
    </p>
    <p v-if="later.length" class="mt-3 flex flex-wrap gap-x-5 gap-y-1">
      <span class="text-muted">{{ $t("home.later") }}</span>
      <NuxtLink
        v-for="{ key, session, at } in later.slice(0, 3)"
        :key="key"
        :to="`/sessions/${session.id}`"
        class="font-medium hover:underline"
      >
        {{ session.title }}, {{ dateTime(at) }}
      </NuxtLink>
    </p>
  </section>
</template>
