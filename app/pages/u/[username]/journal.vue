<script setup lang="ts">
import type { LibraryHubDTO } from "#shared/types/api";
definePageMeta({ shell: "wide" });
const route = useRoute();
const { t } = useI18n();
const errorText = useErrorText();
const username = computed(() => String(route.params.username));
const {
  data: hub,
  error,
  refresh,
} = await useFetch<LibraryHubDTO>(
  () => `/api/players/${encodeURIComponent(username.value)}/library`,
);
const hasHistory = computed(() => hub.value?.days.some((day) => day.minutes));
const title = computed(() =>
  !hub.value || hub.value.isSelf
    ? t("hub.journal")
    : t("hub.journalOf", { name: hub.value.player.displayName }),
);
const journal = useTemplateRef("journal");
const feed = useTemplateRef("feed");
const reload = () => Promise.all([refresh(), journal.value?.refresh(), feed.value?.refresh()]);
useLiveRefresh(["library"], reload, () => hub.value?.player.id ?? "");
useHead({ title: () => `${title.value} - Calltoarms` });
</script>

<template>
  <div class="grid grid-cols-1 gap-8 pb-8 md:pt-6">
    <BackLink :to="`/u/${username}`" :label="hub?.isSelf ? $t('hub.back') : `@${username}`" />
    <h1 class="text-4xl font-semibold">{{ title }}</h1>
    <p v-if="error" class="text-lg">{{ errorText(error) }}</p>
    <template v-else-if="hub">
      <LibraryFigures
        :totals="hub.stats"
        :recent-minutes="hub.recentMinutes"
        :recent-since="hub.recentSince"
      />
      <section>
        <SectionHead :title="$t('hub.activity')" />
        <PlayChart v-if="hasHistory" class="mt-8" :days="hub.days" />
        <p v-else class="text-muted">{{ $t("hub.activityEmpty") }}</p>
      </section>
      <div class="grid grid-cols-1 gap-12 lg:grid-cols-2">
        <section>
          <SectionHead :title="$t('hub.days')" />
          <JournalFeed
            ref="journal"
            :key="hub.player.id"
            :username="hub.player.username"
            :is-self="hub.isSelf"
          />
        </section>
        <section>
          <SectionHead :title="$t('achievements.title')" />
          <AchievementFeed ref="feed" :username="hub.player.username" />
        </section>
      </div>
    </template>
  </div>
</template>
