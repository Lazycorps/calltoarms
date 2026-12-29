<script setup lang="ts">
import type { GameCard } from "#shared/types/api";
const { t } = useI18n();
const store = useMeStore();
const { time } = useFormat();
const { busy, run } = useAction();
const open = ref(false);
const game = ref<GameCard | null>(null);
const note = ref("");
const minutes = ref(120);
const durations = [60, 120, 180, 240, 360].map((value) => ({
  value,
  label: t(`duration.${value}`),
}));
const available = computed(() =>
  store.me?.presence?.state === "available" ? store.me.presence : null,
);

const submit = () =>
  run(async () => {
    await $fetch("/api/presence", {
      method: "PUT",
      body: { gameId: game.value?.id ?? null, note: note.value, minutes: minutes.value },
    });
    await store.load();
    open.value = false;
  }, t("presence.done"));
const stop = () =>
  run(async () => {
    await $fetch("/api/presence", { method: "DELETE" });
    await store.load();
    open.value = false;
  });
</script>

<template>
  <UModal v-model:open="open" :title="$t('presence.title')">
    <UButton
      :color="available ? 'secondary' : 'neutral'"
      variant="subtle"
      icon="i-lucide-hand"
      :label="
        available
          ? `${$t('presence.available')} ${$t('presence.until', { time: time(available.expiresAt) })}`
          : $t('presence.set')
      "
    />
    <template #body>
      <form id="availability-form" class="grid gap-5" @submit.prevent="submit">
        <UFormField :label="$t('presence.game')" :hint="$t('common.optional')">
          <GamePicker v-model="game" />
        </UFormField>
        <UFormField :label="$t('presence.duration')">
          <USelect v-model="minutes" :items="durations" class="w-full" />
        </UFormField>
        <UFormField :label="$t('presence.note')" :hint="$t('common.optional')">
          <UInput
            v-model="note"
            class="w-full"
            maxlength="120"
            :placeholder="$t('presence.notePlaceholder')"
          />
        </UFormField>
      </form>
    </template>
    <template #footer>
      <UButton
        v-if="available"
        color="neutral"
        variant="ghost"
        :label="$t('presence.stop')"
        :disabled="busy"
        @click="stop"
      />
      <UButton
        class="ml-auto"
        type="submit"
        form="availability-form"
        :label="$t('presence.submit')"
        :loading="busy"
      />
    </template>
  </UModal>
</template>
