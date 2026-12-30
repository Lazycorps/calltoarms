<script setup lang="ts">
import type { ChannelDTO, CommunityPerson, MessageDTO } from "#shared/types/api";
import { CHAT_LIMITS } from "#shared/utils/chat";
const props = defineProps<{
  channel: ChannelDTO;
  people: CommunityPerson[];
  replyTo: MessageDTO | null;
  editing: MessageDTO | null;
}>();
const emit = defineEmits<{ submit: [content: string]; cancel: [] }>();
const store = useMeStore();
const text = ref("");
const root = useTemplateRef("root");
const listId = useId();
const area = () => root.value?.querySelector("textarea") ?? null;
const excess = computed(() => text.value.trim().length - CHAT_LIMITS.message);

// ---- Citer un joueur : « @ » suivi du début de son pseudo
const query = ref<string | null>(null);
const highlighted = ref(0);
const suggestions = computed(() => {
  const wanted = query.value?.toLowerCase();
  if (wanted === undefined) return [];
  return props.people
    .filter(
      (person) =>
        person.id !== store.me?.id &&
        (person.username.toLowerCase().startsWith(wanted) ||
          person.displayName.toLowerCase().startsWith(wanted)),
    )
    .slice(0, 6);
});
function detect() {
  const box = area();
  if (!box) return;
  // Lu dans le champ : `text` n'a pas encore reçu la dernière touche
  const found = /(?:^|[\s(])@([\w-]{0,20})$/.exec(box.value.slice(0, box.selectionStart));
  query.value = found ? found[1]! : null;
  highlighted.value = 0;
}
async function cite(person: CommunityPerson) {
  const box = area();
  const end = box?.selectionStart ?? text.value.length;
  const start = end - (query.value?.length ?? 0);
  text.value = `${text.value.slice(0, start)}${person.username} ${text.value.slice(end)}`;
  query.value = null;
  await nextTick();
  const caret = start + person.username.length + 1;
  box?.focus();
  box?.setSelectionRange(caret, caret);
}

// ---- Répondre, modifier
let draft = "";
watch(
  () => props.editing,
  (message, previous) => {
    if (message) {
      if (!previous) draft = text.value;
      text.value = message.content;
    } else {
      text.value = draft;
      draft = "";
    }
  },
);
watch(
  () => props.editing ?? props.replyTo,
  async (message) => {
    if (!message) return;
    // Le menu qui se ferme reprend le focus : passer après lui
    await new Promise((resolve) => setTimeout(resolve, 50));
    area()?.focus();
  },
);

function submit() {
  const content = text.value.trim();
  if (!content || excess.value > 0) return;
  if (!props.editing) text.value = "";
  query.value = null;
  emit("submit", content);
}
/** Au doigt, Entrée passe à la ligne : il n'y a pas de Maj à portée */
const touch = useMediaQuery("(pointer: coarse)");
function onKey(event: KeyboardEvent) {
  // Entrée valide un caractère en cours de composition (japonais, chinois…)
  if (event.isComposing) return;
  const count = suggestions.value.length;
  if (count && ["ArrowDown", "ArrowUp"].includes(event.key)) {
    event.preventDefault();
    highlighted.value = (highlighted.value + (event.key === "ArrowDown" ? 1 : -1) + count) % count;
  } else if (count && ["Enter", "Tab"].includes(event.key)) {
    event.preventDefault();
    void cite(suggestions.value[highlighted.value]!);
  } else if (event.key === "Escape") {
    if (query.value !== null) query.value = null;
    else emit("cancel");
  } else if (event.key === "Enter" && !event.shiftKey && !touch.value) {
    event.preventDefault();
    submit();
  }
}
</script>

<template>
  <form ref="root" class="relative border-t border-default p-3" @submit.prevent="submit">
    <ul
      v-if="suggestions.length"
      :id="listId"
      role="listbox"
      :aria-label="$t('chat.suggestions')"
      class="absolute inset-x-3 bottom-full z-10 mb-1 max-w-sm rounded-md border border-default bg-elevated p-1"
    >
      <li
        v-for="(person, index) in suggestions"
        :id="`${listId}-${index}`"
        :key="person.id"
        role="option"
        :aria-selected="index === highlighted"
        class="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5"
        :class="{ 'bg-accented': index === highlighted }"
        @mousedown.prevent="cite(person)"
      >
        <UAvatar :src="person.avatarUrl ?? undefined" :alt="person.displayName" size="xs" />
        <span class="truncate font-medium">{{ person.displayName }}</span>
        <span class="truncate text-sm text-muted">@{{ person.username }}</span>
      </li>
    </ul>
    <div v-if="editing || replyTo" class="mb-2 flex items-center gap-2 text-sm">
      <span class="min-w-0 grow truncate text-muted">
        <template v-if="editing">{{ $t("chat.editing") }}</template>
        <template v-else>
          <span class="font-semibold">
            {{ $t("chat.replyTo", { name: replyTo!.author.displayName }) }}
          </span>
          {{ replyTo!.content }}
        </template>
      </span>
      <UButton
        size="xs"
        color="neutral"
        variant="ghost"
        icon="i-lucide-x"
        :aria-label="$t('chat.cancel')"
        @click="emit('cancel')"
      />
    </div>
    <div class="flex items-end gap-2">
      <UTextarea
        v-model="text"
        class="grow"
        size="lg"
        autoresize
        :rows="1"
        :maxrows="6"
        :placeholder="$t('chat.placeholder', { name: channel.name })"
        :aria-label="$t('chat.placeholder', { name: channel.name })"
        :aria-controls="suggestions.length ? listId : undefined"
        :aria-activedescendant="suggestions.length ? `${listId}-${highlighted}` : undefined"
        @input="detect"
        @click="detect"
        @blur="query = null"
        @keydown="onKey"
      />
      <UButton
        type="submit"
        size="lg"
        square
        :icon="editing ? 'i-lucide-check' : 'i-lucide-send-horizontal'"
        :aria-label="$t(editing ? 'common.save' : 'chat.send')"
        :disabled="!text.trim() || excess > 0"
      />
    </div>
    <p v-if="excess > 0" class="mt-1 text-sm text-error" role="alert">
      {{ $t("chat.tooLong", { n: excess }) }}
    </p>
  </form>
</template>
