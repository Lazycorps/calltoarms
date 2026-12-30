<script setup lang="ts">
const { t } = useI18n();
const { state } = useCompose();
const live = useLiveStore();
const { items: groups, load: loadGroups } = useCommunities();
const { busy, run } = useAction();

const message = ref("");
const slots = ref(0);
const minutes = ref(60);
const audience = ref<"all" | "selected" | "owners" | "community">("all");
const community = ref<string>();
const recipientIds = ref<string[]>([]);

const durations = [30, 60, 120, 240].map((value) => ({ value, label: t(`duration.${value}`) }));
const slotItems = [
  { value: 0, label: t("common.unlimited") },
  ...[1, 2, 3, 4, 5, 7, 9, 15].map((value) => ({ value, label: String(value) })),
];
const audiences = computed(() => [
  ...(live.friends.length
    ? [
        { value: "all", label: t("call.all") },
        { value: "selected", label: t("call.selected") },
        { value: "owners", label: t("call.owners"), description: t("call.ownersHint") },
      ]
    : []),
  ...(groups.value.length
    ? [{ value: "community", label: t("call.community"), description: t("call.communityHint") }]
    : []),
]);
const incomplete = computed(
  () =>
    (audience.value === "selected" && !recipientIds.value.length) ||
    (audience.value === "community" && !community.value),
);
// Une seule communauté : rien à choisir
watch([audience, groups], () => {
  if (audience.value === "community") community.value ??= groups.value[0]?.value;
});

watch(
  () => state.value.open,
  (open) => {
    if (!open) return;
    message.value = "";
    slots.value = 0;
    minutes.value = 60;
    recipientIds.value = state.value.friendId ? [state.value.friendId] : [];
    community.value = state.value.community ?? undefined;
    audience.value = state.value.community
      ? "community"
      : state.value.friendId
        ? "selected"
        : "all";
    void loadGroups();
  },
);

async function submit() {
  const { game } = state.value;
  if (!game) return;
  await run(async () => {
    const { id } = await $fetch<{ id: string }>("/api/calls", {
      method: "POST",
      body: {
        gameId: game.id,
        message: message.value,
        slots: slots.value || null,
        minutes: minutes.value,
        audience: audience.value,
        recipientIds: recipientIds.value,
        community: audience.value === "community" ? community.value : null,
      },
    });
    state.value.open = false;
    await live.loadCalls();
    await navigateTo(`/calls/${id}`);
  }, t("call.sent"));
}
</script>

<template>
  <UModal v-model:open="state.open" :title="$t('call.title')" :description="$t('app.tagline')">
    <template #body>
      <form id="call-form" class="grid gap-5" @submit.prevent="submit">
        <GamePicker v-model="state.game" />
        <template v-if="state.game">
          <div class="grid grid-cols-2 gap-4">
            <UFormField :label="$t('call.slots')">
              <USelect v-model="slots" :items="slotItems" class="w-full" />
            </UFormField>
            <UFormField :label="$t('call.duration')">
              <USelect v-model="minutes" :items="durations" class="w-full" />
            </UFormField>
          </div>
          <UFormField :label="$t('call.message')" :hint="$t('common.optional')">
            <UInput
              v-model="message"
              class="w-full"
              maxlength="280"
              :placeholder="$t('call.messagePlaceholder')"
            />
          </UFormField>
          <URadioGroup
            v-if="audiences.length"
            v-model="audience"
            :legend="$t('call.audience')"
            :items="audiences"
          />
          <p v-if="!live.friends.length && audience !== 'community'" class="text-muted">
            {{ $t("call.noFriendsHint") }}
          </p>
          <FriendPicker v-if="audience === 'selected'" v-model="recipientIds" />
          <USelect
            v-if="audience === 'community'"
            v-model="community"
            :items="groups"
            :aria-label="$t('call.communityPick')"
          />
        </template>
      </form>
    </template>
    <template #footer>
      <UButton
        color="neutral"
        variant="ghost"
        :label="$t('common.cancel')"
        @click="state.open = false"
      />
      <UButton
        class="ml-auto"
        type="submit"
        form="call-form"
        icon="i-lucide-chevrons-up"
        :label="$t('call.submit')"
        :loading="busy"
        :disabled="!state.game || incomplete"
      />
    </template>
  </UModal>
</template>
