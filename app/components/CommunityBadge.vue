<script setup lang="ts">
import type { CommunityLink } from "#shared/types/api";
/** Pastille carrée d'une communauté ; son nom est écrit à côté */
defineProps<{ community: CommunityLink }>();
</script>

<template>
  <span
    class="grid size-7 shrink-0 place-items-center rounded-md font-display text-sm font-semibold text-white"
    :style="{ backgroundColor: tintOf(community.slug) }"
    aria-hidden="true"
    >{{ initialsOf(community.name) }}</span
  >
</template>
