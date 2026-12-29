<script setup lang="ts">
import type { LibraryEntry } from "#shared/types/api";
/** Date de fin d'un jeu : marqué terminé, ou tous les succès obtenus. Rien sinon. */
const props = defineProps<{ game: LibraryEntry }>();
const { t } = useI18n();
const { date } = useFormat();
const text = computed(() => {
  const { finishedAt, completedAt } = props.game;
  if (finishedAt) return t("library.finishedOn", { date: date(finishedAt) });
  return completedAt ? t("library.completedOn", { date: date(completedAt) }) : null;
});
</script>

<template>
  <p v-if="text" class="flex items-start gap-1 text-secondary">
    <UIcon
      :name="game.finishedAt ? 'i-lucide-flag' : 'i-lucide-trophy'"
      class="mt-[0.2em] size-[1em] shrink-0"
    />{{ text }}
  </p>
</template>
