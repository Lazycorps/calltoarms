<script setup lang="ts">
import type { GameCard } from "#shared/types/api";
import { utcToZoned, zonedToUtc } from "#shared/utils/time";
const open = defineModel<boolean>("open", { required: true });
const props = defineProps<{
  initialGame?: GameCard | null;
  inviteeIds?: string[];
  initialCommunity?: string;
}>();
const { t } = useI18n();
const live = useLiveStore();
const { items: groups, load: loadGroups } = useCommunities();
const { timeZone } = useFormat();
const { busy, run } = useAction();

const game = ref<GameCard | null>(null);
const title = ref("");
const description = ref("");
const dates = ref<string[]>([]);
const length = ref(120);
const max = ref(0);
const invitees = ref<string[]>([]);
/** Vide : seulement des amis */
const FRIENDS = "-";
const community = ref(FRIENDS);
const audiences = computed(() => [
  { value: FRIENDS, label: t("sessions.friendsOnly") },
  ...groups.value,
]);
const MAX_DATES = 8;

const lengths = [60, 90, 120, 180, 240].map((value) => ({ value, label: t(`duration.${value}`) }));
const maxItems = [
  { value: 0, label: t("common.unlimited") },
  ...[2, 3, 4, 5, 6, 8, 10, 16, 20].map((value) => ({ value, label: String(value) })),
];

/** Par défaut : demain à 21 h, dans le fuseau du joueur */
function tomorrowEvening(): string {
  const date = utcToZoned(new Date(Date.now() + 86_400_000), timeZone.value).slice(0, 10);
  return `${date}T21:00`;
}
function addDate() {
  const last = dates.value.at(-1);
  if (!last) return void dates.value.push(tomorrowEvening());
  const next = new Date(Date.parse(`${last}:00Z`) + 86_400_000);
  dates.value.push(next.toISOString().slice(0, 16));
}

watch(
  open,
  (value) => {
    if (!value) return;
    game.value = props.initialGame ?? null;
    title.value = "";
    description.value = "";
    dates.value = [tomorrowEvening()];
    length.value = 120;
    max.value = 0;
    invitees.value = [...(props.inviteeIds ?? [])];
    community.value = props.initialCommunity ?? FRIENDS;
    void loadGroups();
  },
  { immediate: true },
);

async function submit() {
  const chosen = game.value;
  if (!chosen) return;
  await run(async () => {
    const { id } = await $fetch<{ id: string }>("/api/sessions", {
      method: "POST",
      body: {
        gameId: chosen.id,
        title: title.value,
        description: description.value,
        durationMinutes: length.value,
        maxPlayers: max.value || null,
        slots: dates.value
          .filter(Boolean)
          .map((date) => zonedToUtc(date, timeZone.value).toISOString()),
        inviteeIds: community.value === FRIENDS ? invitees.value : [],
        community: community.value === FRIENDS ? null : community.value,
      },
    });
    open.value = false;
    await live.loadSessions();
    await navigateTo(`/sessions/${id}`);
  }, t("sessions.created"));
}
</script>

<template>
  <UModal v-model:open="open" :title="$t('sessions.new')">
    <template #body>
      <form id="session-form" class="grid gap-5" @submit.prevent="submit">
        <GamePicker v-model="game" />
        <template v-if="game">
          <UFormField :label="$t('sessions.name')" :hint="$t('common.optional')">
            <UInput
              v-model="title"
              class="w-full"
              maxlength="80"
              :placeholder="$t('sessions.namePlaceholder')"
            />
          </UFormField>
          <fieldset class="grid gap-2">
            <legend class="mb-1 text-sm font-medium">{{ $t("sessions.dates") }}</legend>
            <div v-for="(_, index) in dates" :key="index" class="flex gap-2">
              <UInput
                v-model="dates[index]"
                type="datetime-local"
                class="grow"
                required
                :aria-label="`${$t('sessions.dates')} ${index + 1}`"
              />
              <UButton
                v-if="dates.length > 1"
                color="neutral"
                variant="ghost"
                icon="i-lucide-x"
                :aria-label="$t('sessions.removeDate')"
                @click="dates.splice(index, 1)"
              />
            </div>
            <UButton
              v-if="dates.length < MAX_DATES"
              class="justify-self-start"
              variant="subtle"
              color="neutral"
              icon="i-lucide-plus"
              :label="$t('sessions.addDate')"
              @click="addDate"
            />
            <p class="text-sm text-muted">{{ $t("sessions.datesHelp", { tz: timeZone }) }}</p>
          </fieldset>
          <div class="grid grid-cols-2 gap-4">
            <UFormField :label="$t('sessions.length')">
              <USelect v-model="length" :items="lengths" class="w-full" />
            </UFormField>
            <UFormField :label="$t('sessions.max')">
              <USelect v-model="max" :items="maxItems" class="w-full" />
            </UFormField>
          </div>
          <UFormField :label="$t('sessions.description')" :hint="$t('common.optional')">
            <UTextarea v-model="description" class="w-full" maxlength="1000" :rows="3" />
          </UFormField>
          <UFormField v-if="groups.length" :label="$t('sessions.inviteWho')">
            <USelect v-model="community" :items="audiences" class="w-full" />
          </UFormField>
          <fieldset v-if="live.friends.length && community === FRIENDS">
            <legend class="mb-2 text-sm font-medium">{{ $t("sessions.invite") }}</legend>
            <FriendPicker v-model="invitees" />
          </fieldset>
        </template>
      </form>
    </template>
    <template #footer>
      <UButton
        class="ml-auto"
        type="submit"
        form="session-form"
        :label="$t('sessions.submit')"
        :loading="busy"
        :disabled="!game || !dates.length"
      />
    </template>
  </UModal>
</template>
