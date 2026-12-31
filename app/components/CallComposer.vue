<script setup lang="ts">
import { zonedToUtc } from "#shared/utils/time";
import type { Audience } from "./ComposeWho.vue";
/** « On joue ? » : un appel tout de suite, ou une session à une ou plusieurs dates */
const { t } = useI18n();
const { state } = useCompose();
const live = useLiveStore();
const { items: groups, load: loadGroups } = useCommunities();
const { timeZone, dateTime } = useFormat();
const firstTime = useSessionTime();
const { busy, run } = useAction();
const now = useClock(30_000);

/** Limite d'invités de l'API des sessions */
const MAX_INVITEES = 100;
const audience = ref<Audience>("all");
const community = ref<string | null>(null);
const friendIds = ref<string[]>([]);
const dates = ref<string[]>([]);
const note = ref("");
const title = ref("");
const slots = ref(0);
const minutes = ref(60);
const max = ref(0);
const length = ref(120);
const details = ref(false);

const later = computed(() => state.value.mode === "later");
const modes = computed(() => [
  { value: "now", label: t("compose.now"), icon: "i-lucide-chevrons-up" },
  { value: "later", label: t("compose.later"), icon: "i-lucide-calendar-days" },
]);
const options = (values: number[]) => [
  { value: 0, label: t("common.unlimited") },
  ...values.map((value) => ({ value, label: String(value) })),
];
const durations = (values: number[]) =>
  values.map((value) => ({ value, label: t(`duration.${value}`) }));
const slotItems = options([1, 2, 3, 4, 5, 7, 9, 15]);
const maxItems = options([2, 3, 4, 5, 6, 8, 10, 16, 20]);
const minuteItems = durations([30, 60, 120, 240]);
const lengthItems = durations([60, 90, 120, 180, 240]);
const noteLimit = computed(() => (later.value ? 1000 : 280));
const allowAll = computed(() => !later.value || live.friends.length <= MAX_INVITEES);

watch(
  () => state.value.open,
  (open) => {
    if (!open) return;
    const { friendIds: friends, community: group, day, mode } = state.value;
    friendIds.value = [...friends];
    community.value = group;
    // Une session n'invite personne d'office ; un appel s'adresse à tous les amis
    audience.value = group ? "community" : friends.length || mode === "later" ? "selected" : "all";
    dates.value = day ? [firstTime(day)] : [];
    note.value = "";
    title.value = "";
    slots.value = 0;
    minutes.value = 60;
    max.value = 0;
    length.value = 120;
    details.value = false;
    void loadGroups();
  },
);
/** Changer de moment garde le choix des joueurs, sauf s'il n'existe pas pour une session */
watch(later, (value) => {
  note.value = note.value.slice(0, noteLimit.value);
  if (value && (audience.value === "owners" || (audience.value === "all" && !allowAll.value)))
    audience.value = "selected";
});

const starts = computed(() => dates.value.map((date) => zonedToUtc(date, timeZone.value)));
const invitees = computed(() => {
  if (audience.value === "all") return live.friends;
  if (audience.value !== "selected") return [];
  return live.friends.filter((friend) => friendIds.value.includes(friend.id));
});
const who = computed(() => {
  if (audience.value === "all") return live.friends.length ? t("compose.who.all") : "";
  if (audience.value === "owners") return t("compose.who.owners");
  if (audience.value === "community")
    return groups.value.find((group) => group.value === community.value)?.label ?? "";
  const names = invitees.value.map((friend) => friend.displayName);
  return names.length > 2
    ? t("compose.who.friends", { n: names.length })
    : new Intl.ListFormat("fr").format(names);
});
/** Ce qui manque encore, dans l'ordre de l'écran */
const missing = computed(() => {
  if (!state.value.game) return t("compose.missing.game");
  if (!later.value)
    return audience.value === "selected" && !friendIds.value.length ? t("compose.missing.who") : "";
  if (!dates.value.length) return t("compose.missing.day");
  return starts.value.some((date) => date.getTime() <= now.value) ? t("compose.missing.past") : "";
});
const summary = computed(() => {
  if (missing.value) return missing.value;
  if (!later.value) {
    const duration = t(`duration.${minutes.value}`);
    return who.value
      ? t("compose.summary.call", { who: who.value, duration })
      : t("compose.summary.callLink", { duration });
  }
  const when =
    starts.value.length > 1
      ? t("compose.summary.vote", { n: starts.value.length })
      : dateTime(starts.value[0]!.toISOString());
  return who.value
    ? t("compose.summary.session", { who: who.value, when })
    : t("compose.summary.alone", { when });
});
const submitLabel = computed(() => {
  if (!later.value) return t("call.submit");
  return who.value ? t("sessions.submit") : t("compose.create");
});

async function call(gameId: number) {
  const { id } = await $fetch<{ id: string }>("/api/calls", {
    method: "POST",
    body: {
      gameId,
      message: note.value,
      slots: slots.value || null,
      minutes: minutes.value,
      audience: audience.value,
      recipientIds: audience.value === "selected" ? friendIds.value : [],
      community: community.value,
    },
  });
  state.value.open = false;
  await live.loadCalls();
  await navigateTo(`/calls/${id}`);
}
async function planSession(gameId: number) {
  const { id } = await $fetch<{ id: string }>("/api/sessions", {
    method: "POST",
    body: {
      gameId,
      title: title.value,
      description: note.value,
      durationMinutes: length.value,
      maxPlayers: max.value || null,
      slots: starts.value.map((date) => date.toISOString()),
      inviteeIds: invitees.value.map((friend) => friend.id),
      community: community.value,
    },
  });
  state.value.open = false;
  await live.loadSessions();
  await navigateTo(`/sessions/${id}`);
}
async function submit() {
  const { game } = state.value;
  if (!game || missing.value) return;
  await (later.value
    ? run(() => planSession(game.id), t("sessions.created"))
    : run(() => call(game.id), t("call.sent")));
}
</script>

<template>
  <UModal
    v-model:open="state.open"
    :title="$t('call.title')"
    :description="$t('app.tagline')"
    :ui="{ content: 'sm:max-w-2xl', footer: 'flex-wrap justify-end gap-x-4 gap-y-2' }"
  >
    <template #body>
      <form id="call-form" class="grid grid-cols-1 gap-6" @submit.prevent="submit">
        <UTabs
          v-model="state.mode"
          :items="modes"
          :content="false"
          size="lg"
          color="neutral"
          class="w-full"
        />
        <section>
          <h3 class="mb-2 text-xl font-semibold">{{ $t("compose.whoTitle") }}</h3>
          <ComposeWho
            v-model:audience="audience"
            v-model:community="community"
            v-model:friend-ids="friendIds"
            :mode="state.mode"
            :allow-all="allowAll"
          />
        </section>
        <section>
          <h3 class="mb-2 text-xl font-semibold">{{ $t("compose.gameTitle") }}</h3>
          <GamePicker
            v-model="state.game"
            covers
            :with-friends="audience === 'selected' ? friendIds : undefined"
          />
        </section>
        <section v-if="later">
          <h3 class="mb-2 text-xl font-semibold">{{ $t("compose.dayTitle") }}</h3>
          <ComposeDates v-model="dates" />
        </section>
        <div class="grid gap-3">
          <UTextarea
            v-model="note"
            class="w-full"
            autoresize
            :rows="1"
            :maxrows="5"
            size="lg"
            icon="i-lucide-message-circle"
            :maxlength="noteLimit"
            :placeholder="$t(later ? 'compose.notePlan' : 'call.messagePlaceholder')"
            :aria-label="$t('call.message')"
          />
          <UButton
            class="justify-self-start"
            color="neutral"
            variant="link"
            :icon="details ? 'i-lucide-chevron-up' : 'i-lucide-sliders-horizontal'"
            :label="$t(later ? 'compose.detailsLater' : 'compose.detailsNow')"
            :aria-expanded="details"
            @click="details = !details"
          />
          <div v-if="details" class="grid grid-cols-2 gap-4">
            <template v-if="later">
              <UFormField class="col-span-2" :label="$t('sessions.name')">
                <UInput
                  v-model="title"
                  class="w-full"
                  maxlength="80"
                  :placeholder="state.game?.name ?? $t('sessions.namePlaceholder')"
                />
              </UFormField>
              <UFormField :label="$t('sessions.length')">
                <USelect v-model="length" :items="lengthItems" class="w-full" />
              </UFormField>
              <UFormField :label="$t('sessions.max')">
                <USelect v-model="max" :items="maxItems" class="w-full" />
              </UFormField>
            </template>
            <template v-else>
              <UFormField :label="$t('call.slots')">
                <USelect v-model="slots" :items="slotItems" class="w-full" />
              </UFormField>
              <UFormField :label="$t('call.duration')">
                <USelect v-model="minutes" :items="minuteItems" class="w-full" />
              </UFormField>
            </template>
          </div>
        </div>
      </form>
    </template>
    <template #footer>
      <p class="min-w-40 grow basis-0 text-sm text-muted" aria-live="polite">{{ summary }}</p>
      <UButton
        size="lg"
        type="submit"
        form="call-form"
        :icon="later ? 'i-lucide-calendar-plus' : 'i-lucide-chevrons-up'"
        :label="submitLabel"
        :loading="busy"
        :disabled="Boolean(missing)"
      />
    </template>
  </UModal>
</template>
