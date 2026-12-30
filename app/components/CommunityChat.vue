<script setup lang="ts">
import type { ChannelDTO, CommunityDTO } from "#shared/types/api";
import { CHAT_LIMITS } from "#shared/utils/chat";
const props = defineProps<{ community: CommunityDTO }>();
const { t } = useI18n();
const route = useRoute();
const live = useLiveStore();
const confirm = useConfirm();
const { busy, run } = useAction();
const owner = computed(() => props.community.role === "owner");
const channels = computed(() => props.community.membership?.channels ?? []);
/** Un salon supprimé pendant la visite ramène au premier */
const current = computed(
  () => channels.value.find((item) => item.id === route.query.salon) ?? channels.value[0],
);
const unreadOf = (id: string) => live.chat.find((item) => item.channelId === id);
const open = (id: string) => navigateTo({ query: { ...route.query, salon: id } });

const naming = ref(false);
const name = ref("");
const renamed = ref<ChannelDTO | null>(null);
function edit(channel: ChannelDTO | null) {
  renamed.value = channel;
  name.value = channel?.name ?? "";
  naming.value = true;
}
const save = () =>
  run(async () => {
    const body = { name: name.value };
    if (renamed.value) await $fetch(`/api/channels/${renamed.value.id}`, { method: "PATCH", body });
    else {
      const { id } = await $fetch<{ id: string }>(
        `/api/communities/${props.community.slug}/channels`,
        { method: "POST", body },
      );
      await open(id);
    }
    naming.value = false;
  });
async function remove(channel: ChannelDTO) {
  if (!(await confirm(t("chat.deleteChannelConfirm", { name: channel.name })))) return;
  await run(() => $fetch(`/api/channels/${channel.id}`, { method: "DELETE" }));
}
const actions = (channel: ChannelDTO) => [
  [
    { label: t("chat.rename"), icon: "i-lucide-pencil", onSelect: () => edit(channel) },
    {
      label: t("chat.deleteChannel"),
      icon: "i-lucide-trash-2",
      color: "error" as const,
      disabled: channels.value.length < 2,
      onSelect: () => void remove(channel),
    },
  ],
];
</script>

<template>
  <div class="grid grid-cols-1 gap-3 md:grid-cols-[11rem_minmax(0,1fr)] md:gap-6">
    <nav :aria-label="$t('chat.channels')" class="min-w-0">
      <ul class="flex gap-1 overflow-x-auto md:grid md:overflow-visible">
        <li
          v-for="channel in channels"
          :key="channel.id"
          class="flex shrink-0 items-center rounded-md"
          :class="
            channel.id === current?.id
              ? 'bg-elevated text-highlighted'
              : 'text-muted hover:text-default'
          "
        >
          <button
            type="button"
            class="flex min-w-0 grow items-center gap-2 rounded-md px-3 py-1.5 text-left font-medium focus-visible:outline-2 focus-visible:outline-primary"
            :aria-current="channel.id === current?.id ? 'true' : undefined"
            @click="open(channel.id)"
          >
            <span class="max-w-40 grow truncate">{{ channel.name }}</span>
            <template v-if="unreadOf(channel.id)?.unread">
              <UBadge
                v-if="unreadOf(channel.id)!.mentions"
                size="sm"
                :label="unreadOf(channel.id)!.mentions"
                aria-hidden="true"
              />
              <span v-else class="size-2 shrink-0 rounded-full bg-inverted" aria-hidden="true" />
              <span class="sr-only">
                {{
                  $t(
                    "chat.unread",
                    { n: unreadOf(channel.id)!.unread },
                    unreadOf(channel.id)!.unread,
                  )
                }}
              </span>
            </template>
          </button>
          <UDropdownMenu v-if="owner" :items="actions(channel)">
            <UButton
              size="xs"
              color="neutral"
              variant="ghost"
              icon="i-lucide-ellipsis-vertical"
              :aria-label="$t('chat.manage', { name: channel.name })"
            />
          </UDropdownMenu>
        </li>
        <li v-if="owner && channels.length < CHAT_LIMITS.channels" class="shrink-0">
          <UButton
            color="neutral"
            variant="ghost"
            icon="i-lucide-plus"
            :label="$t('chat.newChannel')"
            @click="edit(null)"
          />
        </li>
      </ul>
    </nav>
    <ChatChannel v-if="current" :key="current.id" :channel="current" :community="community" />
    <UModal v-model:open="naming" :title="$t(renamed ? 'chat.rename' : 'chat.newChannel')">
      <template #body>
        <form id="channel-form" @submit.prevent="save">
          <UFormField :label="$t('chat.channelName')">
            <UInput
              v-model="name"
              class="w-full"
              size="lg"
              autofocus
              required
              :maxlength="CHAT_LIMITS.channelName"
            />
          </UFormField>
        </form>
      </template>
      <template #footer>
        <UButton
          class="ml-auto"
          type="submit"
          form="channel-form"
          :label="$t('common.save')"
          :loading="busy"
          :disabled="!name.trim()"
        />
      </template>
    </UModal>
  </div>
</template>
