<script setup lang="ts">
import type { CommunityRole, MessageDTO } from "#shared/types/api";
import { REACTIONS, splitMessage } from "#shared/utils/chat";
import { canModerate } from "#shared/utils/community";
const props = defineProps<{ message: MessageDTO; grouped: boolean; role: CommunityRole }>();
const emit = defineEmits<{
  reply: [];
  edit: [];
  remove: [];
  react: [emoji: string, on: boolean];
}>();
const { t } = useI18n();
const store = useMeStore();
const report = useReport();
const { time, dateTime } = useFormat();
const choosing = ref(false);
const mine = computed(() => props.message.author.id === store.me?.id);
const segments = computed(() => splitMessage(props.message.content, props.message.mentions));
const actions = computed(() => [
  [
    { label: t("chat.reply"), icon: "i-lucide-reply", onSelect: () => emit("reply") },
    ...(mine.value
      ? [{ label: t("chat.edit"), icon: "i-lucide-pencil", onSelect: () => emit("edit") }]
      : [
          {
            label: t("player.report"),
            icon: "i-lucide-flag",
            onSelect: () =>
              report.open(
                { kind: "message", messageId: props.message.id },
                props.message.author.displayName,
              ),
          },
        ]),
  ],
  ...(mine.value || canModerate(props.role)
    ? [
        [
          {
            label: t("chat.remove"),
            icon: "i-lucide-trash-2",
            color: "error" as const,
            onSelect: () => emit("remove"),
          },
        ],
      ]
    : []),
]);
function pick(emoji: string) {
  choosing.value = false;
  emit("react", emoji, !props.message.reactions.some((item) => item.emoji === emoji && item.mine));
}
</script>

<template>
  <article
    class="group relative flex gap-3 px-4 hover:bg-elevated/50"
    :class="[
      grouped ? 'py-0.5' : 'mt-2 pt-1 pb-0.5',
      { 'border-l-2 border-primary bg-primary/10 pl-3.5': message.mentionsMe },
    ]"
  >
    <div class="w-9 shrink-0">
      <UAvatar
        v-if="!grouped"
        :src="message.author.avatarUrl ?? undefined"
        :alt="message.author.displayName"
        size="lg"
      />
    </div>
    <div class="min-w-0 grow">
      <p v-if="message.reply" class="flex items-center gap-1.5 text-sm text-muted">
        <UIcon name="i-lucide-reply" class="size-4 shrink-0" />
        <span class="shrink-0 font-semibold">{{ message.reply.author }}</span>
        <span class="truncate">{{ message.reply.excerpt }}</span>
      </p>
      <p v-if="!grouped" class="flex items-baseline gap-2">
        <NuxtLink
          :to="`/u/${message.author.username}`"
          class="truncate font-semibold hover:underline"
        >
          {{ message.author.displayName }}
        </NuxtLink>
        <time
          class="shrink-0 text-xs text-muted"
          :datetime="message.createdAt"
          :title="dateTime(message.createdAt)"
        >
          {{ time(message.createdAt) }}
        </time>
      </p>
      <p class="pr-16 break-words whitespace-pre-wrap">
        <template v-for="(part, index) in segments" :key="index"
          ><a
            v-if="part.type === 'link'"
            :href="part.href"
            target="_blank"
            rel="noopener noreferrer nofollow ugc"
            class="text-primary underline"
            >{{ part.text }}</a
          ><span v-else-if="part.type === 'mention'" class="font-semibold text-primary">{{
            part.text
          }}</span
          ><template v-else>{{ part.text }}</template></template
        ><span v-if="message.editedAt" class="text-xs text-muted"> ({{ $t("chat.edited") }})</span>
      </p>
      <div v-if="message.reactions.length" class="flex flex-wrap gap-1 py-1">
        <button
          v-for="item in message.reactions"
          :key="item.emoji"
          type="button"
          class="flex items-center gap-1.5 rounded-full border px-2 text-sm tabular-nums focus-visible:outline-2 focus-visible:outline-primary"
          :class="item.mine ? 'border-primary bg-primary/15' : 'border-accented'"
          :aria-pressed="item.mine"
          :aria-label="`${item.emoji} ${item.count}`"
          @click="emit('react', item.emoji, !item.mine)"
        >
          <span aria-hidden="true">{{ item.emoji }}</span> {{ item.count }}
        </button>
      </div>
    </div>
    <div
      class="absolute top-0 right-2 flex rounded-md opacity-0 group-focus-within:opacity-100 group-hover:bg-elevated group-hover:opacity-100 pointer-coarse:opacity-70 has-data-[state=open]:opacity-100"
    >
      <UPopover v-model:open="choosing" :content="{ align: 'end' }">
        <UButton
          size="xs"
          color="neutral"
          variant="ghost"
          icon="i-lucide-smile-plus"
          :aria-label="$t('chat.react')"
        />
        <template #content>
          <div class="flex p-1">
            <UButton
              v-for="emoji in REACTIONS"
              :key="emoji"
              color="neutral"
              variant="ghost"
              square
              :aria-label="$t('chat.reactWith', { emoji })"
              @click="pick(emoji)"
            >
              <span class="text-lg" aria-hidden="true">{{ emoji }}</span>
            </UButton>
          </div>
        </template>
      </UPopover>
      <UDropdownMenu :items="actions" :content="{ align: 'end' }">
        <UButton
          size="xs"
          color="neutral"
          variant="ghost"
          icon="i-lucide-ellipsis"
          :aria-label="$t('chat.actions')"
        />
      </UDropdownMenu>
    </div>
  </article>
</template>
