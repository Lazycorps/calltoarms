<script setup lang="ts">
import type { AchievementHighlight } from "#shared/types/api";
/** Tous les succès obtenus par un joueur, page par page */
const props = defineProps<{ username: string }>();
const { t } = useI18n();
const { busy, run } = useAction();
const by = ref<"recent" | "rarest">("recent");
const sorts = computed(() => [
  { value: "recent" as const, label: t("stats.recent") },
  { value: "rarest" as const, label: t("stats.rarest") },
]);
interface Page {
  items: AchievementHighlight[];
  more: boolean;
}
const url = computed(() => `/api/players/${encodeURIComponent(props.username)}/achievements`);
const { data: first, refresh } = useLazyFetch<Page>(url, { query: { by } });
const items = ref<AchievementHighlight[]>([]);
const hasMore = ref(false);
watch(
  first,
  (page) => {
    items.value = [...(page?.items ?? [])];
    hasMore.value = page?.more ?? false;
  },
  { immediate: true },
);
const more = () =>
  run(async () => {
    const page = await $fetch<Page>(url.value, {
      query: { by: by.value, offset: items.value.length },
    });
    items.value.push(...page.items);
    hasMore.value = page.more;
  });
defineExpose({ refresh });
</script>

<template>
  <div class="grid max-w-3xl gap-4">
    <USelect
      v-model="by"
      :items="sorts"
      class="w-56 justify-self-start"
      :aria-label="$t('library.sortLabel')"
    />
    <p v-if="first && !items.length" class="text-muted">{{ $t("hub.noAchievements") }}</p>
    <HighlightList :items="items" :by="by" described />
    <UButton
      v-if="hasMore"
      class="justify-self-center"
      color="neutral"
      variant="subtle"
      :label="$t('library.more')"
      :loading="busy"
      @click="more"
    />
  </div>
</template>
