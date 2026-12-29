<script setup lang="ts">
import { type GameCard, PLATFORMS, type Platform } from "#shared/types/api";
const props = defineProps<{ initialGame?: GameCard }>();
const open = defineModel<boolean>("open", { required: true });
const emit = defineEmits<{ saved: [] }>();
const { t } = useI18n();
const { busy, run } = useAction();
const { platformName, platformIcon } = usePlatforms();
const game = ref<GameCard | null>(null);
const platform = ref<Platform>("nintendo");
const hours = ref<number | null>(null);
const items = computed(() =>
  PLATFORMS.map((value) => ({ value, label: platformName(value), icon: platformIcon(value) })),
);
watch(open, (value) => {
  if (!value) return;
  game.value = props.initialGame ?? null;
  hours.value = null;
});
const save = async () => {
  const done = await run(
    () =>
      $fetch("/api/library", {
        method: "PUT",
        body: {
          gameId: game.value!.id,
          platform: platform.value,
          playtimeMinutes: Math.round((hours.value ?? 0) * 60),
        },
      }),
    t("library.added"),
  );
  if (!done) return;
  open.value = false;
  emit("saved");
};
</script>

<template>
  <UModal v-model:open="open" :title="$t('library.add')" :description="$t('library.addHelp')">
    <template #body>
      <form id="manual-game" class="grid gap-5" @submit.prevent="save">
        <GamePicker v-model="game" />
        <UFormField :label="$t('library.platform')">
          <USelect v-model="platform" :items="items" class="w-full" />
        </UFormField>
        <UFormField :label="$t('library.hours')" :hint="$t('common.optional')">
          <UInputNumber v-model="hours" :min="0" :max="100000" class="w-full" />
        </UFormField>
      </form>
    </template>
    <template #footer>
      <UButton color="neutral" variant="ghost" :label="$t('common.cancel')" @click="open = false" />
      <UButton
        class="ml-auto"
        type="submit"
        form="manual-game"
        :label="$t('library.save')"
        :loading="busy"
        :disabled="!game"
      />
    </template>
  </UModal>
</template>
