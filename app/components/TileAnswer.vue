<script setup lang="ts">
import type { CallDTO } from "#shared/types/api";
/** Réponse à un appel, sur une tuile colorée */
const props = defineProps<{ call: CallDTO }>();
const { busy, answer, full, coming } = useCallAnswer(() => props.call);
</script>

<template>
  <div class="flex flex-wrap gap-2">
    <UButton
      v-if="call.isHost || coming || full"
      size="lg"
      :class="ON_TINT"
      :icon="coming ? 'i-lucide-check' : 'i-lucide-arrow-right'"
      :label="$t(coming ? `call.${call.myResponse}` : 'call.view')"
      :to="`/calls/${call.id}`"
    />
    <template v-else>
      <UButton
        size="lg"
        :class="ON_TINT"
        icon="i-lucide-zap"
        :label="$t('call.joining')"
        :disabled="busy"
        @click="answer('joining')"
      />
      <UButton
        size="lg"
        :class="ON_TINT_OUTLINE"
        :label="$t('call.soon')"
        :disabled="busy"
        @click="answer('soon')"
      />
    </template>
  </div>
</template>
