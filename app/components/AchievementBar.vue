<script setup lang="ts">
import type { AchievementProgress } from "#shared/types/api";
const props = defineProps<{ progress: AchievementProgress; label?: string }>();
const percent = computed(() => Math.floor((props.progress.unlocked / props.progress.total) * 100));
</script>

<template>
  <div class="grid gap-1 text-sm">
    <p class="flex justify-between gap-2 text-muted">
      <span class="truncate">{{
        label ?? $t("achievements.count", { n: progress.unlocked, total: progress.total })
      }}</span>
      <span class="font-medium tabular-nums">{{ percent }} %</span>
    </p>
    <div class="h-1 overflow-hidden rounded-full bg-elevated" aria-hidden="true">
      <div class="h-full rounded-full bg-secondary" :style="{ width: `${percent}%` }" />
    </div>
  </div>
</template>
