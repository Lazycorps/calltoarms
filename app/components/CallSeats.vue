<script setup lang="ts">
import type { CallDTO } from "#shared/types/api";
/** Une place par joueur attendu : occupée par un visage, ou vide */
const props = defineProps<{ call: Pick<CallDTO, "host" | "slots" | "taken" | "players"> }>();
const MAX_SEATS = 8;
const seated = computed(() =>
  props.call.players.filter((player) => ["joining", "soon"].includes(player.response)),
);
const empty = computed(() =>
  props.call.slots === null
    ? 0
    : Math.min(props.call.slots - props.call.taken, MAX_SEATS - seated.value.length),
);
</script>

<template>
  <div class="flex flex-wrap items-center gap-1.5">
    <UAvatar :src="call.host.avatarUrl ?? undefined" :alt="call.host.displayName" size="sm" />
    <UAvatar
      v-for="player in seated.slice(0, MAX_SEATS)"
      :key="player.id"
      :src="player.avatarUrl ?? undefined"
      :alt="player.displayName"
      size="sm"
      :class="{ 'opacity-60': player.response === 'soon' }"
    />
    <span
      v-for="index in Math.max(0, empty)"
      :key="index"
      class="size-7 rounded-full border-2 border-dashed border-accented"
    />
    <span class="ml-1 text-sm text-muted">
      {{
        call.slots === null
          ? $t("call.coming", { n: call.taken }, call.taken)
          : call.taken >= call.slots
            ? $t("call.full")
            : $t("call.seats", { taken: call.taken, slots: call.slots })
      }}
    </span>
  </div>
</template>
