<script setup lang="ts">
import type { JournalEntry, JournalPage } from "#shared/types/api";
/** Journal de progression : ce que le joueur a fait, jour par jour */
const props = defineProps<{ username: string; isSelf: boolean }>();
const { t } = useI18n();
const { hours, civilDay, percent } = useFormat();
const { busy, run } = useAction();
const url = computed(() => `/api/players/${encodeURIComponent(props.username)}/journal`);
const { data: first, refresh } = useLazyFetch<JournalPage>(url);
const older = ref<JournalEntry[]>([]);
const before = ref<string | null>(null);
watch(
  first,
  (page) => {
    // Un rechargement repart du début : les jours ont pu glisser d'une page à l'autre
    older.value = [];
    before.value = page?.before ?? null;
  },
  { immediate: true },
);
const more = () =>
  run(async () => {
    const page = await $fetch<JournalPage>(url.value, { query: { before: before.value } });
    older.value.push(...page.entries);
    before.value = page.before;
  });
defineExpose({ refresh });

const days = computed(() => [
  ...Map.groupBy([...(first.value?.entries ?? []), ...older.value], (entry) => entry.day),
]);
const summary = (entry: JournalEntry) =>
  [
    entry.minutes ? t("hub.played", { h: hours(entry.minutes) }) : null,
    entry.unlocked ? t("hub.unlocked", entry.unlocked) : null,
  ]
    .filter(Boolean)
    .join(", ");
const query = computed(() => (props.isSelf ? undefined : { with: props.username }));
</script>

<template>
  <div class="grid gap-6">
    <p v-if="first && !days.length" class="text-muted">{{ $t("hub.journalEmpty") }}</p>
    <section v-for="[day, entries] in days" :key="day">
      <h3 class="border-b border-default pb-1.5 font-sans font-medium text-muted">
        {{ civilDay(day) }}
      </h3>
      <ul>
        <li v-for="entry in entries" :key="entry.game.id" class="flex gap-4 py-3">
          <NuxtLink :to="{ path: `/g/${entry.game.slug}`, query }" tabindex="-1" aria-hidden="true">
            <GameCover class="w-14" :name="entry.game.name" :cover-url="entry.game.coverUrl" />
          </NuxtLink>
          <div class="min-w-0 grow">
            <NuxtLink
              :to="{ path: `/g/${entry.game.slug}`, query }"
              class="font-display text-xl leading-tight font-semibold hover:underline"
              >{{ entry.game.name }}</NuxtLink
            >
            <p v-if="summary(entry)" class="text-muted">{{ summary(entry) }}</p>
            <p
              v-if="entry.finished"
              class="mt-1 flex items-center gap-1.5 font-medium text-secondary"
            >
              <UIcon name="i-lucide-flag" class="size-4" />{{ $t("hub.finished") }}
            </p>
            <p
              v-if="entry.completed"
              class="mt-1 flex items-center gap-1.5 font-medium text-secondary"
            >
              <UIcon name="i-lucide-trophy" class="size-4" />{{ $t("hub.completed") }}
            </p>
            <ul v-if="entry.achievements.length" class="mt-2 grid gap-x-4 gap-y-2 sm:grid-cols-2">
              <li
                v-for="item in entry.achievements"
                :key="item.key"
                class="flex min-w-0 items-center gap-2 text-sm"
              >
                <AchievementIcon :url="item.iconUrl" class="size-8!" />
                <span class="min-w-0">
                  <span class="block truncate">{{ item.name }}</span>
                  <span v-if="item.rarity !== null" class="block text-muted">
                    {{ $t("achievements.rarity", { n: percent(item.rarity) }) }}
                  </span>
                </span>
              </li>
            </ul>
            <p
              v-if="entry.achievements.length && entry.unlocked > entry.achievements.length"
              class="mt-2 text-sm text-muted"
            >
              {{ $t("hub.others", entry.unlocked - entry.achievements.length) }}
            </p>
          </div>
        </li>
      </ul>
    </section>
    <UButton
      v-if="before"
      class="justify-self-start"
      color="neutral"
      variant="subtle"
      :label="$t('hub.older')"
      :loading="busy"
      @click="more"
    />
  </div>
</template>
