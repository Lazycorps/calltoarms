<script setup lang="ts">
import type { AvatarProps } from "@nuxt/ui";
import type { PlayerCard, PresenceDTO } from "#shared/types/api";
/** Avatar avec sa pastille : verte en jeu, claire si le joueur est dispo */
const props = defineProps<{
  player: PlayerCard;
  presence?: PresenceDTO | null;
  size?: AvatarProps["size"];
}>();
const chip = computed(() =>
  props.presence
    ? {
        inset: true,
        position: "bottom-right" as const,
        color: props.presence.state === "playing" ? ("secondary" as const) : ("neutral" as const),
        size: "xl" as const,
      }
    : undefined,
);
</script>

<template>
  <UAvatar
    :src="player.avatarUrl ?? undefined"
    :alt="player.displayName"
    :size="size ?? 'lg'"
    :chip="chip"
  />
</template>
