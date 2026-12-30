<script setup lang="ts">
import type { CommunityCard, GameCard } from "#shared/types/api";
const { t } = useI18n();
const creating = ref(false);
const tab = ref("mine");
const tabs = computed(() => [
  { value: "mine", label: t("community.mine") },
  { value: "discover", label: t("community.discover") },
]);
const { data: mine, status, refresh } = useLazyFetch<CommunityCard[]>("/api/communities");
useLiveRefresh(["community"], refresh);

const text = ref("");
const query = refDebounced(
  computed(() => text.value.trim()),
  250,
);
const game = ref<GameCard | null>(null);
const filtering = ref(false);
const { data: found, execute } = useLazyFetch<CommunityCard[]>("/api/communities/discover", {
  query: computed(() => ({ q: query.value || undefined, gameId: game.value?.id })),
  immediate: false,
});
watch(tab, (value) => value === "discover" && void execute());
watch(game, (value) => value && (filtering.value = false));
useHead({ title: () => `${t("community.title")} - Calltoarms` });
</script>

<template>
  <div class="grid gap-6 pb-8">
    <div class="flex flex-wrap items-center justify-between gap-4">
      <h1 class="text-4xl font-semibold">{{ $t("community.title") }}</h1>
      <UButton icon="i-lucide-plus" :label="$t('community.new')" @click="creating = true" />
    </div>
    <UTabs v-model="tab" :items="tabs" :content="false" variant="link" />

    <template v-if="tab === 'mine'">
      <USkeleton v-if="!mine && status === 'pending'" class="h-28" />
      <ul v-else-if="mine?.length" class="grid gap-3 sm:grid-cols-2">
        <li v-for="item in mine" :key="item.slug"><CommunityTile :community="item" /></li>
      </ul>
      <p v-else class="text-muted">{{ $t("community.none") }}</p>
    </template>

    <template v-else>
      <div class="grid gap-3">
        <UInput
          v-model="text"
          size="lg"
          type="search"
          icon="i-lucide-search"
          :placeholder="$t('community.search')"
          :aria-label="$t('community.search')"
        />
        <GamePicker v-if="filtering || game" v-model="game" />
        <UButton
          v-if="game || filtering"
          class="justify-self-start"
          color="neutral"
          variant="ghost"
          icon="i-lucide-x"
          :label="$t('community.allGames')"
          @click="
            game = null;
            filtering = false;
          "
        />
        <UButton
          v-else
          class="justify-self-start"
          color="neutral"
          variant="subtle"
          icon="i-lucide-gamepad-2"
          :label="$t('community.filterGame')"
          @click="filtering = true"
        />
      </div>
      <ul v-if="found?.length" class="grid gap-3 sm:grid-cols-2">
        <li v-for="item in found" :key="item.slug"><CommunityTile :community="item" /></li>
      </ul>
      <p v-else-if="found" class="text-muted">{{ $t("community.noResults") }}</p>
    </template>
    <CommunityForm v-model:open="creating" />
  </div>
</template>
