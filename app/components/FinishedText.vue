<script setup lang="ts">
import type { LibraryEntry } from "#shared/types/api";
/**
 * Date de fin d'un jeu : marqué terminé, ou tous les succès obtenus. Rien sinon.
 * `compact` : l'icône et la date seules, sur une ligne.
 */
const props = defineProps<{ game: LibraryEntry; compact?: boolean }>();
const { t } = useI18n();
const { date } = useFormat();
const text = computed(() => {
  const { finishedAt, completedAt } = props.game;
  if (finishedAt) return t("library.finishedOn", { date: date(finishedAt) });
  return completedAt ? t("library.completedOn", { date: date(completedAt) }) : null;
});
const shortDate = computed(() => {
  const iso = props.game.finishedAt ?? props.game.completedAt;
  return props.compact && iso ? date(iso) : null;
});
</script>

<template>
  <p v-if="text" class="flex items-start gap-1 text-secondary" :title="compact ? text : undefined">
    <UIcon
      :name="game.finishedAt ? 'i-lucide-flag' : 'i-lucide-trophy'"
      class="mt-[0.2em] size-[1em] shrink-0"
    />
    <template v-if="shortDate">
      <span class="truncate" aria-hidden="true">{{ shortDate }}</span>
      <span class="sr-only">{{ text }}</span>
    </template>
    <template v-else>{{ text }}</template>
  </p>
</template>
