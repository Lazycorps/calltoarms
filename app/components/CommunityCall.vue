<script setup lang="ts">
import type { CallDTO } from "#shared/types/api";
/** Appel en cours, en petit, dans la colonne d'une communauté */
const props = defineProps<{ call: CallDTO }>();
const { busy, answer, full, coming } = useCallAnswer(() => props.call);
</script>

<template>
  <div class="grid gap-2.5 rounded-lg bg-elevated p-3">
    <NuxtLink :to="`/calls/${call.id}`" class="group flex items-center gap-3">
      <GameCover class="w-9 shrink-0" :name="call.game.name" :cover-url="call.game.coverUrl" />
      <span class="min-w-0">
        <span class="block truncate font-semibold group-hover:underline">{{ call.game.name }}</span>
        <span class="block truncate text-sm text-muted">
          {{ call.isHost ? $t("call.yours") : $t("call.by", { name: call.host.displayName }) }}
        </span>
      </span>
    </NuxtLink>
    <CallFuse :created-at="call.createdAt" :expires-at="call.expiresAt" />
    <UButton
      v-if="!call.isHost && !coming"
      block
      icon="i-lucide-zap"
      :label="$t(full ? 'call.full' : 'call.joining')"
      :disabled="busy || full"
      @click="answer('joining')"
    />
    <p v-else-if="coming" class="flex items-center gap-1.5 text-sm font-medium text-secondary">
      <UIcon name="i-lucide-check" class="size-4" />{{ $t(`call.${call.myResponse}`) }}
    </p>
  </div>
</template>
