<script setup lang="ts">
import type { CallResponse } from "#shared/types/api";
const props = defineProps<{ current: CallResponse | null; full: boolean; busy?: boolean }>();
const emit = defineEmits<{ answer: [response: "joining" | "soon" | "declined"] }>();
const coming = computed(() => props.current === "joining" || props.current === "soon");
const answers = [
  { value: "joining", icon: "i-lucide-zap" },
  { value: "soon", icon: "i-lucide-timer" },
  { value: "declined", icon: "i-lucide-moon" },
] as const;
</script>

<template>
  <div class="flex flex-wrap gap-2">
    <UButton
      v-for="answer in answers"
      :key="answer.value"
      :icon="answer.icon"
      :label="$t(`call.${answer.value}`)"
      :aria-pressed="current === answer.value"
      :color="answer.value === 'declined' ? 'neutral' : 'primary'"
      :variant="
        current === answer.value
          ? 'solid'
          : answer.value === 'joining' && !current
            ? 'solid'
            : answer.value === 'joining' && current === 'pending'
              ? 'solid'
              : 'subtle'
      "
      :disabled="busy || (full && !coming && answer.value !== 'declined')"
      @click="emit('answer', answer.value)"
    />
  </div>
</template>
