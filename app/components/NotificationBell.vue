<script setup lang="ts">
import type { NotificationDTO } from "#shared/types/api";
import { notificationLink, notificationTextKey } from "#shared/utils/notifications";
defineProps<{ side?: "right" | "bottom" }>();
const live = useLiveStore();
const { t } = useI18n();
const { ago } = useFormat();
const open = ref(false);

watch(open, async (value) => {
  if (value && live.unread) {
    await $fetch("/api/notifications/read", { method: "POST" }).catch(() => {});
  }
});
const text = (item: NotificationDTO) =>
  t(`notifications.${notificationTextKey(item.type, item.data)}`, {
    actor: item.actor?.displayName ?? "",
    game: item.data.gameName ?? "",
    title: item.data.title ?? "",
    community: item.data.community ?? "",
  });
</script>

<template>
  <UPopover v-model:open="open" :content="{ align: 'end', side: side ?? 'bottom' }">
    <UChip :show="live.unread > 0" :text="live.unread" size="xl" inset>
      <UButton
        color="neutral"
        variant="ghost"
        icon="i-lucide-bell"
        :aria-label="`${$t('notifications.title')} (${live.unread})`"
      />
    </UChip>
    <template #content>
      <div class="max-h-[70dvh] w-80 max-w-[calc(100vw-2rem)] overflow-y-auto p-2">
        <h2 class="p-2 text-lg font-semibold">{{ $t("notifications.title") }}</h2>
        <p v-if="!live.notifications.length" class="p-2 text-muted">
          {{ $t("notifications.none") }}
        </p>
        <NuxtLink
          v-for="item in live.notifications"
          :key="item.id"
          :to="notificationLink(item.type, item.data)"
          class="flex gap-3 rounded-md p-2 hover:bg-elevated"
          @click="open = false"
        >
          <UAvatar
            :src="item.actor?.avatarUrl ?? undefined"
            :alt="item.actor?.displayName"
            :icon="item.actor ? undefined : 'i-lucide-calendar-days'"
            size="sm"
          />
          <span class="min-w-0">
            <span class="block" :class="{ 'font-semibold': !item.readAt }">{{ text(item) }}</span>
            <span class="text-sm text-muted">{{ ago(item.createdAt) }}</span>
          </span>
        </NuxtLink>
      </div>
    </template>
  </UPopover>
</template>
