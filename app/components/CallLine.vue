<script setup lang="ts">
import type { CallDTO } from "#shared/types/api";
/** Un appel en une phrase : qui appelle, les places libres, le temps qui reste */
const props = defineProps<{ call: CallDTO }>();
const { t } = useI18n();
const now = useClock(15_000);
const text = computed(() => {
  const { slots, taken, expiresAt } = props.call;
  const minutes = Math.max(1, Math.ceil((Date.parse(expiresAt) - now.value) / 60_000));
  const time =
    minutes < 60
      ? `${minutes} min`
      : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}`;
  const free = slots === null ? null : Math.max(0, slots - taken);
  return [
    free === null ? null : free ? t("call.free", { n: free }, free) : t("call.full").toLowerCase(),
    t("call.expiresIn", { time }).toLowerCase(),
  ]
    .filter(Boolean)
    .join(", ");
});
</script>

<template>
  <span><CallOrigin :call="call" />, {{ text }}</span>
</template>
