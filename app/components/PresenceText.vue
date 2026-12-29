<script setup lang="ts">
import type { PresenceDTO } from "#shared/types/api";
defineProps<{ presence: PresenceDTO }>();
const { time } = useFormat();
</script>

<template>
  <span class="flex items-center gap-1.5 text-sm">
    <span
      class="size-2 shrink-0 rounded-full"
      :class="presence.state === 'playing' ? 'bg-secondary' : 'border-2 border-secondary'"
      aria-hidden="true"
    />
    <span class="truncate text-muted">
      <template v-if="presence.state === 'playing'">
        {{ $t("presence.playing", { game: presence.game?.name ?? "" }) }}
      </template>
      <template v-else>
        {{
          presence.game
            ? $t("presence.availableFor", { game: presence.game.name })
            : $t("presence.available")
        }}
        {{ $t("presence.until", { time: time(presence.expiresAt) }) }}
        <template v-if="presence.note">· {{ presence.note }}</template>
      </template>
    </span>
  </span>
</template>
