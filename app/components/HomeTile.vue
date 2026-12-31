<script setup lang="ts">
import type { HomeTile } from "~/composables/useHomeTiles";
const props = defineProps<{ tile: HomeTile; big?: boolean }>();
const MAX_FACES = 4;
const link = computed(() => {
  const { call, game, faces } = props.tile;
  if (call) return `/calls/${call.id}`;
  return game ? `/g/${game.slug}` : `/u/${faces[0]!.username}`;
});
const extra = computed(() => props.tile.faces.length - MAX_FACES);
</script>

<template>
  <article
    class="relative isolate flex flex-col justify-between gap-5 overflow-hidden rounded-lg text-white"
    :class="big ? 'min-h-64 p-6' : 'min-h-36 p-4.5 sm:min-h-44'"
    :style="{ backgroundColor: tintOf(tile.title) }"
  >
    <!-- L'image se fond dans la couleur avant d'atteindre le texte, qui reste lisible -->
    <img
      v-if="tile.game?.coverUrl"
      :src="tile.game.coverUrl"
      alt=""
      loading="lazy"
      class="absolute inset-y-0 right-0 -z-10 h-full w-1/2 [mask-image:linear-gradient(to_right,transparent_5%,black_90%)] object-cover"
    />
    <div class="grid gap-1.5" :class="{ 'max-w-[64%] text-shadow-md': tile.game?.coverUrl }">
      <h2
        class="leading-none font-semibold break-words uppercase"
        :class="big ? 'text-5xl lg:text-6xl' : 'text-3xl'"
      >
        <NuxtLink :to="link" class="line-clamp-3 hover:underline">{{ tile.title }}</NuxtLink>
      </h2>
      <p class="font-medium" :class="{ 'text-lg': big }">
        <CallLine v-if="tile.call" :call="tile.call" />
        <template v-else>{{ tile.line }}</template>
      </p>
    </div>
    <div class="flex flex-wrap items-center gap-3">
      <div v-if="tile.faces.length" class="flex items-center gap-1">
        <UTooltip
          v-for="player in tile.faces.slice(0, MAX_FACES)"
          :key="player.id"
          :text="player.displayName"
        >
          <UAvatar
            :src="player.avatarUrl ?? undefined"
            :alt="player.displayName"
            :size="big ? 'lg' : 'sm'"
          />
        </UTooltip>
        <span v-if="extra > 0" class="text-sm font-semibold">+{{ extra }}</span>
      </div>
      <TileAnswer v-if="tile.call" class="ml-auto" :call="tile.call" />
      <UButton
        v-else-if="tile.action"
        class="ml-auto"
        :class="ON_TINT"
        size="lg"
        :icon="tile.action.icon"
        :label="tile.action.label"
        :to="tile.action.to"
        @click="tile.action.run?.()"
      />
    </div>
  </article>
</template>
