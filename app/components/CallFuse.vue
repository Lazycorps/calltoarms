<script setup lang="ts">
/** Mèche : se consume jusqu'à la fin de l'appel */
const props = defineProps<{ createdAt: string; expiresAt: string }>();
const { t } = useI18n();
const now = useClock(5000);
const left = computed(() => Math.max(0, new Date(props.expiresAt).getTime() - now.value));
const share = computed(
  () =>
    (left.value / (new Date(props.expiresAt).getTime() - new Date(props.createdAt).getTime())) *
    100,
);
const label = computed(() => {
  const minutes = Math.ceil(left.value / 60_000);
  const time =
    minutes >= 60
      ? `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}`
      : `${minutes} min`;
  return t("call.expiresIn", { time });
});
</script>

<template>
  <div class="flex items-center gap-3">
    <div class="h-1 grow rounded-full bg-elevated" aria-hidden="true">
      <div
        class="h-full rounded-full bg-primary transition-[width] duration-1000"
        :style="{ width: `${share}%` }"
      />
    </div>
    <span class="shrink-0 text-sm text-muted tabular-nums">{{ label }}</span>
  </div>
</template>
