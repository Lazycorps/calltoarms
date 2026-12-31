<script setup lang="ts">
import type { LibraryEntry } from "#shared/types/api";
/** Marque un de ses jeux comme terminé, ou retire la marque */
const props = defineProps<{ game: LibraryEntry; compact?: boolean; size?: "md" | "lg" }>();
const emit = defineEmits<{ changed: [] }>();
const { t } = useI18n();
const { busy, run } = useAction();
const done = computed(() => props.game.finishedAt !== null);
const label = computed(() => t(done.value ? "library.finished" : "library.finish"));
const toggle = () =>
  run(async () => {
    await $fetch("/api/library/finished", {
      method: "PUT",
      body: { gameId: props.game.id, finished: !done.value },
    });
    emit("changed");
  });
</script>

<template>
  <UButton
    :size="compact ? 'sm' : (size ?? 'md')"
    :square="compact"
    :icon="done ? 'i-lucide-check' : 'i-lucide-flag'"
    :color="done ? 'secondary' : 'neutral'"
    variant="subtle"
    :label="compact ? undefined : label"
    :aria-label="compact ? `${$t('library.finish')} : ${game.name}` : undefined"
    :aria-pressed="done"
    :title="compact ? label : undefined"
    :loading="busy"
    @click="toggle"
  />
</template>
