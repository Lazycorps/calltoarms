<script setup lang="ts">
import type { CallDTO, ChannelDTO, CommunityDTO, MessageDTO } from "#shared/types/api";
import { dayIn } from "#shared/utils/time";
const props = defineProps<{
  channel: ChannelDTO;
  community: CommunityDTO;
  /** Appels en cours, placés dans le fil à leur heure */
  calls: CallDTO[];
}>();
const { t } = useI18n();
const store = useMeStore();
const live = useLiveStore();
const confirm = useConfirm();
const { civilDay, timeZone } = useFormat();
const chat = useChannel(props.channel.id);
const { items, waiting, hasOlder, ready, failed, lastRead } = chat;

const scroller = useTemplateRef("scroller");
const atBottom = ref(true);
const replyTo = ref<MessageDTO | null>(null);
const editing = ref<MessageDTO | null>(null);
const GROUP_MS = 5 * 60_000;

const timeline = computed(() =>
  [...props.calls].sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
);
/** Appels lancés après le dernier message */
const lastCalls = computed(() => {
  const last = items.value.at(-1)?.createdAt ?? "";
  return timeline.value.filter((call) => call.createdAt >= last);
});
/** Messages avec leurs séparateurs ; ceux d'un même auteur à la suite sont regroupés */
const rows = computed(() => {
  const mine = store.me?.id;
  const firstNew = items.value.find(
    (item) => lastRead.value !== null && item.id > lastRead.value && item.author.id !== mine,
  )?.id;
  let shown = 0;
  return items.value.map((message, index) => {
    const previous = items.value[index - 1];
    const calls = timeline.value.slice(shown).filter((call) => call.createdAt < message.createdAt);
    shown += calls.length;
    const day = dayIn(new Date(message.createdAt), timeZone.value);
    const newDay = !previous || dayIn(new Date(previous.createdAt), timeZone.value) !== day;
    const isNew = message.id === firstNew;
    return {
      message,
      calls,
      day: newDay ? civilDay(day) : null,
      isNew,
      grouped:
        !newDay &&
        !isNew &&
        !calls.length &&
        !message.reply &&
        previous!.author.id === message.author.id &&
        Date.parse(message.createdAt) - Date.parse(previous!.createdAt) < GROUP_MS,
    };
  });
});

function toBottom() {
  const box = scroller.value;
  if (box) box.scrollTop = box.scrollHeight;
}
function onScroll() {
  const box = scroller.value;
  if (!box) return;
  atBottom.value = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
}
/** Garde sous les yeux le message affiché quand des plus anciens s'ajoutent au-dessus */
async function older() {
  const box = scroller.value;
  if (!box) return;
  const fromEnd = box.scrollHeight - box.scrollTop;
  await chat.loadOlder();
  await nextTick();
  box.scrollTop = box.scrollHeight - fromEnd;
}
// Suit la conversation seulement si le joueur est déjà en bas
watch(
  [items, waiting, lastCalls],
  async () => {
    if (!atBottom.value) return;
    await nextTick();
    toBottom();
  },
  { flush: "pre" },
);

const visibility = useDocumentVisibility();
let marked = 0;
let left = false;
/** Lu : le bas du salon est affiché dans un onglet visible */
const read = useThrottleFn(
  async () => {
    const last = items.value.at(-1)?.id ?? 0;
    if (left || !atBottom.value || visibility.value !== "visible" || last <= marked) return;
    marked = last;
    const entry = live.chat.find((item) => item.channelId === props.channel.id);
    if (entry) entry.unread = entry.mentions = 0;
    await $fetch(`/api/channels/${props.channel.id}/read`, {
      method: "PUT",
      body: { messageId: last },
    }).catch(() => (marked = 0));
  },
  1_000,
  true,
);
watch([items, atBottom, visibility], () => void read());
watch(atBottom, (value) => (live.viewing = value ? props.channel.id : null), { immediate: true });
onBeforeUnmount(() => {
  left = true;
  if (live.viewing === props.channel.id) live.viewing = null;
});
onMounted(() => void chat.load());

async function submit(content: string) {
  const edited = editing.value;
  if (edited) {
    // En cas d'échec, le texte modifié reste dans le champ
    if ((await chat.edit(edited.id, content)) && editing.value === edited) editing.value = null;
    return;
  }
  atBottom.value = true;
  chat.send(content, replyTo.value);
  replyTo.value = null;
}
async function remove(message: MessageDTO) {
  if (await confirm(t("chat.removeConfirm"))) await chat.remove(message.id);
}
</script>

<template>
  <section :aria-label="channel.name" class="flex min-h-0 grow flex-col">
    <div class="relative min-h-0 grow">
      <div
        ref="scroller"
        class="h-full overflow-y-auto overscroll-contain py-3"
        tabindex="0"
        role="log"
        :aria-label="channel.name"
        @scroll.passive="onScroll"
      >
        <div v-if="failed" class="grid justify-items-center gap-3 p-6">
          <p class="text-muted">{{ $t("common.loadFailed") }}</p>
          <UButton variant="subtle" :label="$t('common.retry')" @click="chat.load()" />
        </div>
        <p
          v-else-if="ready && !items.length && !waiting.length && !calls.length"
          class="p-6 text-muted"
        >
          {{ $t("chat.empty") }}
        </p>
        <div v-if="hasOlder" class="grid justify-items-center pb-2">
          <UButton
            color="neutral"
            variant="ghost"
            icon="i-lucide-arrow-up"
            :label="$t('chat.older')"
            @click="older"
          />
        </div>
        <template v-for="row in rows" :key="row.message.id">
          <CallCard
            v-for="call in row.calls"
            :key="call.id"
            class="mx-4 my-3 max-w-2xl"
            :call="call"
          />
          <p v-if="row.day" class="px-4 pt-5 pb-1 text-sm font-semibold text-muted">
            {{ row.day }}
          </p>
          <p
            v-if="row.isNew"
            class="mx-4 mt-3 border-t border-primary pt-1 text-sm font-semibold text-primary"
          >
            {{ $t("chat.newMessages") }}
          </p>
          <ChatMessage
            :message="row.message"
            :grouped="row.grouped"
            :role="community.role ?? 'member'"
            @reply="
              editing = null;
              replyTo = row.message;
            "
            @edit="
              replyTo = null;
              editing = row.message;
            "
            @remove="remove(row.message)"
            @react="(emoji, on) => chat.react(row.message.id, emoji, on)"
          />
        </template>
        <CallCard
          v-for="call in lastCalls"
          :key="call.id"
          class="mx-4 my-3 max-w-2xl"
          :call="call"
        />
        <div v-for="item in waiting" :key="item.clientId" class="px-4 py-1 pl-16">
          <p class="break-words whitespace-pre-wrap" :class="{ 'opacity-60': !item.failed }">
            {{ item.content }}
          </p>
          <p v-if="item.failed" class="flex flex-wrap items-center gap-2 text-sm text-error">
            {{ $t("chat.failed") }}
            <UButton size="xs" :label="$t('common.retry')" @click="chat.deliver(item)" />
            <UButton
              size="xs"
              color="neutral"
              variant="ghost"
              :label="$t('common.delete')"
              @click="chat.discard(item.clientId)"
            />
          </p>
          <span v-else class="sr-only">{{ $t("chat.sending") }}</span>
        </div>
      </div>
      <UButton
        v-if="!atBottom"
        class="absolute right-4 bottom-3 rounded-full shadow-lg"
        color="neutral"
        icon="i-lucide-arrow-down"
        :aria-label="$t('chat.toBottom')"
        @click="toBottom"
      />
    </div>
    <ChatInput
      :channel="channel"
      :people="community.membership?.people ?? []"
      :reply-to="replyTo"
      :editing="editing"
      @submit="submit"
      @cancel="editing = replyTo = null"
    />
  </section>
</template>
