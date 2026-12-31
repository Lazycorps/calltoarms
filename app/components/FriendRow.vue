<script setup lang="ts">
import type { FriendDTO } from "#shared/types/api";
const props = defineProps<{ friend: FriendDTO }>();
const { t } = useI18n();
const { start } = useCompose();
const { items } = usePlayerActions(() => props.friend);
const call = () =>
  start({ friendIds: [props.friend.id], game: props.friend.presence?.game ?? undefined });
</script>

<template>
  <li class="flex items-center gap-3 py-2.5">
    <NuxtLink :to="`/u/${friend.username}`" class="flex min-w-0 grow items-center gap-3">
      <UAvatar :src="friend.avatarUrl ?? undefined" :alt="friend.displayName" size="lg" />
      <span class="min-w-0">
        <span class="block truncate font-semibold">{{ friend.displayName }}</span>
        <PresenceText v-if="friend.presence" :presence="friend.presence" />
        <span v-else class="block truncate text-sm text-muted">@{{ friend.username }}</span>
      </span>
    </NuxtLink>
    <UIcon
      v-if="friend.muted"
      name="i-lucide-bell-off"
      class="size-4 text-muted"
      :aria-label="t('friends.muted')"
    />
    <UButton
      variant="subtle"
      size="sm"
      icon="i-lucide-chevrons-up"
      :label="$t('friends.call')"
      @click="call"
    />
    <UDropdownMenu :items="items" :content="{ align: 'end' }">
      <UButton
        color="neutral"
        variant="ghost"
        size="sm"
        icon="i-lucide-ellipsis"
        :aria-label="$t('common.more')"
      />
    </UDropdownMenu>
  </li>
</template>
