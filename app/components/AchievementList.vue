<script setup lang="ts">
import type { AchievementDTO, AchievementSetDTO, PlayerCard } from "#shared/types/api";
/** Succès d'un jeu : les siens d'abord, avec les amis qui ont chacun d'eux */
const props = defineProps<{
  sets: AchievementSetDTO[];
  friend: PlayerCard | null;
  friends: PlayerCard[];
}>();
const { t } = useI18n();
const { date, percent } = useFormat();
const { platformName } = usePlatforms();
const MAX_FACES = 3;

const platform = ref(String(props.sets.findIndex((set) => set.mine) || 0));
const platforms = computed(() =>
  props.sets.map((set, index) => ({ value: String(index), label: platformName(set.platform) })),
);
const current = computed(() => props.sets[Number(platform.value)] ?? props.sets[0]!);
type Filter = "all" | "unlocked" | "locked";
const filter = ref<Filter>("all");
const unlocked = computed(() => current.value.achievements.filter((item) => item.unlocked).length);
const filters = computed(() => [
  { value: "all" as const, label: t("achievements.all") },
  {
    value: "locked" as const,
    label: `${t("achievements.locked")}, ${current.value.achievements.length - unlocked.value}`,
  },
  { value: "unlocked" as const, label: `${t("achievements.unlocked")}, ${unlocked.value}` },
]);
/** Obtenus d'abord, du plus récent au plus ancien ; les autres dans l'ordre du jeu */
const items = computed(() =>
  current.value.achievements
    .filter((item) => filter.value === "all" || item.unlocked === (filter.value === "unlocked"))
    .sort(
      (a, b) =>
        Number(b.unlocked) - Number(a.unlocked) ||
        (b.unlockedAt ?? "").localeCompare(a.unlockedAt ?? ""),
    ),
);
const PAGE = 12;
const open = ref(false);
watch([filter, platform], () => (open.value = false));
// « Voir les 2 autres » prendrait autant de place que les deux lignes
const shown = computed(() =>
  open.value || items.value.length <= PAGE + 2 ? items.value : items.value.slice(0, PAGE),
);
const faces = (item: AchievementDTO) =>
  props.friends.filter((friend) => item.friends.includes(friend.id));
const detail = (item: AchievementDTO) => {
  if (item.secret) return t("achievements.secretHelp");
  const parts = [
    item.unlockedAt ? t("achievements.unlockedAt", { date: date(item.unlockedAt) }) : null,
    item.points ? t("achievements.points", { n: item.points }) : null,
  ];
  return parts.filter(Boolean).join(", ");
};
</script>

<template>
  <section>
    <div class="flex flex-wrap items-center justify-between gap-3 pb-3">
      <h2 class="text-2xl font-semibold">{{ $t("achievements.title") }}</h2>
      <FilterPills v-model="filter" :label="$t('achievements.title')" :items="filters" />
    </div>
    <FilterPills
      v-if="sets.length > 1"
      v-model="platform"
      class="pb-3"
      :label="$t('library.platform')"
      :items="platforms"
    />
    <div v-if="friend" class="grid gap-x-8 gap-y-3 pb-4 sm:grid-cols-2">
      <AchievementBar v-if="current.mine" :progress="current.mine" :label="$t('compare.you')" />
      <AchievementBar
        v-if="current.friend"
        :progress="current.friend"
        :label="friend.displayName"
      />
      <p v-else class="text-muted">
        {{ $t("achievements.friendNone", { name: friend.displayName }) }}
      </p>
    </div>
    <p v-if="!items.length" class="border-t border-default py-4 text-muted">
      {{ $t("achievements.none") }}
    </p>
    <ul class="grid grid-cols-1 gap-x-12 2xl:grid-cols-2 min-[150rem]:grid-cols-3">
      <li
        v-for="item in shown"
        :key="item.key"
        class="flex items-center gap-3.5 border-t border-default py-3"
      >
        <AchievementIcon :url="item.iconUrl" :locked="!item.unlocked" />
        <div class="min-w-0 grow">
          <p class="font-medium" :class="{ 'text-muted': !item.unlocked }">
            {{ item.name ?? $t("achievements.secret") }}
          </p>
          <p v-if="item.description" class="text-sm text-muted">{{ item.description }}</p>
          <p v-if="detail(item)" class="text-sm text-muted">{{ detail(item) }}</p>
        </div>
        <p v-if="item.rarity !== null" class="hidden shrink-0 text-sm text-muted sm:block">
          {{ $t("achievements.rarity", { n: percent(item.rarity) }) }}
        </p>
        <div v-if="friend" class="flex shrink-0 gap-3">
          <span
            v-for="side in [
              { name: $t('compare.you'), has: item.unlocked },
              { name: friend.displayName, has: item.friendUnlocked },
            ]"
            :key="side.name"
            class="grid w-14 justify-items-center gap-0.5 text-xs text-muted"
          >
            <UIcon
              :name="side.has ? 'i-lucide-check' : 'i-lucide-minus'"
              class="size-5"
              :class="{ 'text-secondary': side.has }"
              role="img"
              :aria-label="$t(side.has ? 'achievements.has' : 'achievements.hasNot')"
            />
            <span class="w-full truncate text-center">{{ side.name }}</span>
          </span>
        </div>
        <div v-else-if="friends.length" class="flex w-25 shrink-0 justify-end gap-1">
          <UTooltip
            v-for="player in faces(item).slice(0, MAX_FACES)"
            :key="player.id"
            :text="player.displayName"
          >
            <UAvatar :src="player.avatarUrl ?? undefined" :alt="player.displayName" size="sm" />
          </UTooltip>
          <span
            v-if="faces(item).length > MAX_FACES"
            class="self-center text-sm text-muted tabular-nums"
          >
            +{{ faces(item).length - MAX_FACES }}
          </span>
        </div>
      </li>
    </ul>
    <UButton
      v-if="shown.length < items.length"
      class="mt-3"
      color="neutral"
      variant="outline"
      icon="i-lucide-chevron-down"
      :label="$t('achievements.others', { n: items.length - shown.length })"
      @click="open = true"
    />
  </section>
</template>
