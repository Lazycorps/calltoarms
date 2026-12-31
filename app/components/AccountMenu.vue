<script setup lang="ts">
import type { DropdownMenuItem } from "@nuxt/ui";
defineProps<{ items: DropdownMenuItem[][]; side?: "right" | "bottom" }>();
const store = useMeStore();
</script>

<template>
  <UDropdownMenu :items="items" :content="{ align: 'end', side: side ?? 'bottom' }">
    <button
      type="button"
      class="rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      :aria-label="$t('nav.account')"
    >
      <UAvatar
        :src="store.me?.avatarUrl ?? undefined"
        :alt="store.me?.displayName ?? ''"
        size="md"
      />
    </button>
  </UDropdownMenu>
</template>
