<script setup lang="ts">
import type { AchievementDTO, AchievementSetDTO, PlayerCard } from "#shared/types/api";
const props = defineProps<{ sets: AchievementSetDTO[]; friend: PlayerCard | null }>();
const { t } = useI18n();
const { ago, percent } = useFormat();
const { platformName, platformIcon } = usePlatforms();

const index = ref("0");
const tabs = computed(() =>
  props.sets.map((set, position) => ({
    value: String(position),
    label: platformName(set.platform),
    icon: platformIcon(set.platform),
  })),
);
const current = computed(() => props.sets[Number(index.value)] ?? props.sets[0]!);
type Filter = "all" | "unlocked" | "locked";
const filter = ref<Filter>("all");
const filters = computed(() =>
  (["all", "unlocked", "locked"] as const).map((value) => ({
    value,
    label: t(`achievements.${value}`),
  })),
);
const keep = (item: AchievementDTO) =>
  filter.value === "all" || item.unlocked === (filter.value === "unlocked");
const items = computed(() => current.value.achievements.filter(keep));
const detail = (item: AchievementDTO) =>
  [
    item.rarity === null ? null : t("achievements.rarity", { n: percent(item.rarity) }),
    item.points ? t("achievements.points", { n: item.points }) : null,
    item.unlockedAt ? t("achievements.unlockedAt", { date: ago(item.unlockedAt) }) : null,
  ]
    .filter(Boolean)
    .join(" · ");
</script>

<template>
  <div class="grid gap-5">
    <UTabs v-if="sets.length > 1" v-model="index" :items="tabs" :content="false" variant="link" />
    <div class="grid gap-3 sm:grid-cols-2">
      <AchievementBar
        v-if="current.mine"
        :progress="current.mine"
        :label="friend ? $t('compare.you') : undefined"
      />
      <AchievementBar
        v-if="friend && current.friend"
        :progress="current.friend"
        :label="friend.displayName"
      />
    </div>
    <p v-if="friend && !current.friend" class="text-muted">
      {{ $t("achievements.friendNone", { name: friend.displayName }) }}
    </p>
    <UTabs
      v-model="filter"
      :items="filters"
      :content="false"
      size="sm"
      color="neutral"
      class="max-w-sm"
    />
    <p v-if="!items.length" class="text-muted">{{ $t("achievements.none") }}</p>
    <ul class="divide-y divide-default">
      <li v-for="item in items" :key="item.key" class="flex items-center gap-3 py-3">
        <AchievementIcon :url="item.iconUrl" :locked="!item.unlocked" />
        <div class="min-w-0 grow">
          <p class="font-medium" :class="{ 'text-muted': !item.unlocked }">
            {{ item.name ?? $t("achievements.secret") }}
          </p>
          <p v-if="item.secret" class="text-sm text-muted">{{ $t("achievements.secretHelp") }}</p>
          <p v-else-if="item.description" class="text-sm text-muted">{{ item.description }}</p>
          <p class="text-sm text-muted">{{ detail(item) }}</p>
        </div>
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
              :aria-label="$t(side.has ? 'achievements.unlocked' : 'achievements.locked')"
            />
            <span class="w-full truncate text-center">{{ side.name }}</span>
          </span>
        </div>
        <UIcon
          v-else-if="item.unlocked"
          name="i-lucide-check"
          class="size-5 shrink-0 text-secondary"
          :aria-label="$t('achievements.unlocked')"
        />
      </li>
    </ul>
  </div>
</template>
