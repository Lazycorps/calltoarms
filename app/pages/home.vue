<script setup lang="ts">
import type { GameChoice, HomeActivityDTO } from "#shared/types/api";
definePageMeta({ shell: "full", heading: "home.question" });
const live = useLiveStore();
const { start } = useCompose();
const { communities, load } = useCommunities();
onMounted(load);
const { data: activity, status, refresh } = useLazyFetch<HomeActivityDTO>("/api/home/activity");
const { data: trends } = useLazyFetch<GameChoice[]>("/api/games/trends", { default: () => [] });
// Les bibliothèques des amis se synchronisent souvent : regrouper les rechargements
const reload = useDebounceFn(refresh, 2_000);
useLiveRefresh(["library", "community", "friends"], reload);
const tiles = useHomeTiles(activity, communities, trends);
/** Chaque écran n'affiche que des colonnes complètes */
const columns = computed(() => [
  tiles.value.length >= 7 && "2xl:grid-cols-[1.6fr_repeat(3,1fr)]",
  tiles.value.length >= 9 && "min-[150rem]:grid-cols-[1.6fr_repeat(4,1fr)]",
]);
const visibility = (index: number, total: number) => {
  if (index < 5) return "";
  if (index < 7) return total >= 7 ? "max-2xl:hidden" : "hidden!";
  return total >= 9 ? "max-[150rem]:hidden" : "hidden!";
};
/** Attendre appels, amis et activité : les tuiles ne changent pas de place sous le doigt */
const ready = computed(() => (live.ready || live.failed) && status.value !== "pending");
const settled = ref(false);
watch(ready, (value) => value && (settled.value = true), { immediate: true });
useHead({ title: "Calltoarms" });
</script>

<template>
  <div class="grid grid-cols-1 gap-10 pb-8">
    <div
      class="grid grid-cols-1 gap-10 xl:grid-cols-[minmax(0,1fr)_20rem] xl:grid-rows-[auto_1fr] 2xl:grid-cols-[minmax(0,1fr)_24rem]"
    >
      <div v-if="!settled" class="grid gap-4 md:h-102 md:grid-cols-[1.6fr_1fr_1fr] md:grid-rows-2">
        <USkeleton
          v-for="index in 5"
          :key="index"
          class="min-h-44"
          :class="index === 1 ? 'md:row-span-2' : 'max-md:hidden'"
        />
      </div>
      <div
        v-else-if="tiles.length"
        class="grid grid-cols-1 gap-4 sm:auto-rows-fr sm:grid-cols-2 lg:min-h-102 lg:grid-cols-[1.6fr_1fr_1fr]"
        :class="columns"
      >
        <HomeTile
          v-for="(tile, index) in tiles"
          :key="tile.key"
          :tile="tile"
          :big="index === 0"
          :class="[
            index === 0
              ? 'sm:col-span-2 lg:col-span-1 lg:row-span-2'
              : { 'max-md:hidden': tile.secondary },
            visibility(index, tiles.length),
          ]"
        />
      </div>
      <div v-else class="grid content-center justify-items-center gap-4 rounded-lg bg-muted p-8">
        <p class="text-muted">{{ $t("home.noCalls") }}</p>
        <UButton size="lg" icon="i-lucide-chevrons-up" :label="$t('call.new')" @click="start()" />
      </div>
      <!-- Sous xl, les deux colonnes se défont : amis, sessions, semaine, puis nouvelles.
           Sur mobile, les amis ont leur onglet et leurs parties sont dans les nouvelles -->
      <div class="max-xl:contents xl:row-span-2 xl:grid xl:grid-cols-1 xl:content-start xl:gap-10">
        <HomeFriends class="max-md:hidden" />
        <HomeFeed v-if="activity" class="max-xl:order-last" :activity="activity" />
      </div>
      <div class="grid grid-cols-1 content-start gap-10">
        <HomeCalendar />
        <FriendsWeek
          v-if="activity?.friends.length"
          class="max-md:hidden"
          :days="activity.days"
          :friends="activity.friends"
        />
      </div>
    </div>
  </div>
</template>
