<script setup lang="ts">
import {
  LINKED_PLATFORMS,
  NOTIFICATION_TYPES,
  type LinkedPlatform,
  type MeDTO,
  type NotificationType,
  type PlatformAccountDTO,
  type PlayerCard,
  type PsnLinkDTO,
  type WowCharacterDTO,
} from "#shared/types/api";
const { t, te } = useI18n();
const route = useRoute();
const toast = useToast();
const store = useMeStore();
const push = usePush();
const { platformName } = usePlatforms();
const { busy, run } = useAction();

const form = reactive({
  displayName: store.me?.displayName ?? "",
  bio: store.me?.bio ?? "",
  timezone: store.me?.timezone ?? "Europe/Luxembourg",
});
const zones = Intl.supportedValuesOf("timeZone");
const saveProfile = () => run(() => store.update({ ...form }), t("common.saved"));
const setPrivacy = (changes: Partial<MeDTO>) => run(() => store.update(changes));

const { data: platforms, refresh } = useLazyFetch<{
  available: LinkedPlatform[];
  accounts: PlatformAccountDTO[];
  psnLink: PsnLinkDTO | null;
  wowCharacters: WowCharacterDTO[];
}>("/api/platforms");
/** Plateformes proposées sur ce serveur, et celles dont le joueur a des données */
const cards = computed(() =>
  LINKED_PLATFORMS.map((platform) => ({
    platform,
    available: platforms.value?.available.includes(platform) ?? false,
    account: platforms.value?.accounts.find((item) => item.platform === platform),
  })).filter((card) => card.available || card.account),
);
useLiveRefresh(["library"], refresh, () => store.me?.id ?? "");

const { data: blocked, refresh: refreshBlocked } = useLazyFetch<PlayerCard[]>("/api/blocks", {
  default: () => [],
});
const unblock = (id: string) =>
  run(async () => {
    await $fetch(`/api/blocks/${id}`, { method: "DELETE" });
    await refreshBlocked();
  });

const { data: prefs } = useLazyFetch<NotificationPrefs>("/api/notifications/prefs");
const toTime = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
const toMinutes = (value: string) => {
  const [hours = 0, minutes = 0] = value.split(":").map(Number);
  return hours * 60 + minutes;
};
const savePrefs = (changes: Partial<NotificationPrefs>) =>
  run(async () => {
    const next = { ...prefs.value!, ...changes };
    const { disabledPush, quietStart, quietEnd } = next;
    await $fetch("/api/notifications/prefs", {
      method: "PUT",
      body: { disabledPush, quietStart, quietEnd },
    });
    prefs.value = next;
  });
const toggleType = (type: NotificationType, on: boolean) => {
  const others = prefs.value!.disabledPush.filter((item) => item !== type);
  return savePrefs({ disabledPush: on ? others : [...others, type] });
};
const togglePush = (on: boolean) =>
  run(() => (on ? push.enable(prefs.value!.pushKey!) : push.disable()));

const deleting = ref(false);
const typed = ref("");
const remove = () =>
  run(async () => {
    await $fetch("/api/me", { method: "DELETE", body: { confirm: typed.value } });
    window.location.href = "/";
  });

onMounted(async () => {
  void push.refresh();
  const { platform, result } = route.query;
  const linked = LINKED_PLATFORMS.find((item) => item === platform);
  if (!linked || !result) return;
  const key = `settings.linkResults.${String(result)}`;
  toast.add({
    title: t(te(key) ? key : "settings.linkResults.failed", { name: platformName(linked) }),
    color: result === "linked" ? "success" : "error",
  });
  await navigateTo("/settings", { replace: true });
});
useHead({ title: () => `${t("settings.title")} - Calltoarms` });
</script>

<template>
  <div v-if="store.me" class="grid max-w-2xl gap-12 pb-12">
    <h1 class="text-4xl font-semibold">{{ $t("settings.title") }}</h1>

    <form class="grid gap-4" @submit.prevent="saveProfile">
      <h2 class="text-2xl font-semibold">{{ $t("settings.profile") }}</h2>
      <UFormField :label="$t('settings.displayName')">
        <UInput v-model="form.displayName" class="w-full" maxlength="40" required />
      </UFormField>
      <UFormField :label="$t('settings.bio')" :hint="$t('common.optional')">
        <UTextarea v-model="form.bio" class="w-full" maxlength="300" :rows="3" />
      </UFormField>
      <UFormField :label="$t('settings.timezone')">
        <USelectMenu v-model="form.timezone" :items="zones" class="w-full" />
      </UFormField>
      <UButton
        type="submit"
        class="justify-self-start"
        :label="$t('common.save')"
        :loading="busy"
      />
    </form>

    <section class="grid gap-4">
      <h2 class="text-2xl font-semibold">{{ $t("settings.platforms") }}</h2>
      <PlatformCard
        v-for="card in cards"
        :key="card.platform"
        v-bind="card"
        :psn-link="platforms?.psnLink ?? null"
        :wow-characters="platforms?.wowCharacters ?? []"
        @changed="refresh"
      />
      <p v-if="platforms && !cards.length" class="text-muted">
        {{ $t("settings.noPlatforms") }}
      </p>
      <p class="text-muted">{{ $t("settings.otherPlatforms") }}</p>
    </section>

    <section class="grid gap-4">
      <h2 class="text-2xl font-semibold">{{ $t("settings.privacy") }}</h2>
      <USwitch
        :model-value="store.me.presenceVisibility === 'friends'"
        :label="$t('settings.showPresence')"
        @update:model-value="(on) => setPrivacy({ presenceVisibility: on ? 'friends' : 'nobody' })"
      />
      <USwitch
        :model-value="store.me.libraryVisibility === 'friends'"
        :label="$t('settings.showLibrary')"
        @update:model-value="(on) => setPrivacy({ libraryVisibility: on ? 'friends' : 'nobody' })"
      />
      <USwitch
        :model-value="store.me.discoverable"
        :label="$t('settings.discoverable')"
        @update:model-value="(on) => setPrivacy({ discoverable: on })"
      />
      <h3 class="text-lg font-semibold">{{ $t("settings.blockedPlayers") }}</h3>
      <p v-if="!blocked.length" class="text-muted">{{ $t("settings.noBlocked") }}</p>
      <ul v-else class="divide-y divide-default">
        <li v-for="player in blocked" :key="player.id" class="flex items-center gap-3 py-2">
          <UAvatar :src="player.avatarUrl ?? undefined" :alt="player.displayName" />
          <span class="grow truncate">{{ player.displayName }}</span>
          <UButton
            size="sm"
            color="neutral"
            variant="subtle"
            :label="$t('settings.unblock')"
            @click="unblock(player.id)"
          />
        </li>
      </ul>
    </section>

    <section v-if="prefs" class="grid gap-4">
      <h2 class="text-2xl font-semibold">{{ $t("settings.notifications") }}</h2>
      <p v-if="!prefs.pushKey" class="text-muted">{{ $t("settings.pushUnavailable") }}</p>
      <p v-else-if="!push.supported.value" class="text-muted">
        {{ $t("settings.pushUnsupported") }}
      </p>
      <template v-else>
        <USwitch
          :model-value="push.enabled.value"
          :label="$t('settings.push')"
          :disabled="push.denied.value"
          @update:model-value="togglePush"
        />
        <p v-if="push.denied.value" class="text-muted">{{ $t("settings.pushDenied") }}</p>
      </template>
      <div class="grid gap-3 border-l-2 border-default pl-4">
        <USwitch
          v-for="type in NOTIFICATION_TYPES"
          :key="type"
          size="sm"
          :model-value="!prefs.disabledPush.includes(type)"
          :label="$t(`settings.types.${type}`)"
          @update:model-value="(on) => toggleType(type, on)"
        />
      </div>
      <USwitch
        :model-value="prefs.quietStart !== null"
        :label="$t('settings.quiet')"
        :description="$t('settings.quietHelp')"
        @update:model-value="
          (on) =>
            savePrefs(
              on ? { quietStart: 1380, quietEnd: 480 } : { quietStart: null, quietEnd: null },
            )
        "
      />
      <div v-if="prefs.quietStart !== null && prefs.quietEnd !== null" class="flex gap-4">
        <UFormField :label="$t('settings.from')">
          <UInput
            type="time"
            :model-value="toTime(prefs.quietStart)"
            @change="
              (event: Event) =>
                savePrefs({ quietStart: toMinutes((event.target as HTMLInputElement).value) })
            "
          />
        </UFormField>
        <UFormField :label="$t('settings.to')">
          <UInput
            type="time"
            :model-value="toTime(prefs.quietEnd)"
            @change="
              (event: Event) =>
                savePrefs({ quietEnd: toMinutes((event.target as HTMLInputElement).value) })
            "
          />
        </UFormField>
      </div>
    </section>

    <section class="grid justify-items-start gap-4">
      <h2 class="text-2xl font-semibold">{{ $t("settings.account") }}</h2>
      <UButton
        external
        to="/api/me/export"
        color="neutral"
        variant="subtle"
        icon="i-lucide-download"
        :label="$t('settings.export')"
      />
      <UButton
        color="neutral"
        variant="subtle"
        icon="i-lucide-log-out"
        :label="$t('settings.revoke')"
        @click="store.leave('/api/auth/revoke')"
      />
      <UModal
        v-model:open="deleting"
        :title="$t('settings.delete')"
        :description="$t('settings.deleteText')"
      >
        <UButton color="error" variant="ghost" :label="$t('settings.delete')" />
        <template #body>
          <UFormField :label="$t('settings.deleteConfirm', { name: store.me.username })">
            <UInput v-model="typed" class="w-full" autocomplete="off" />
          </UFormField>
        </template>
        <template #footer>
          <UButton
            color="error"
            :label="$t('common.delete')"
            :loading="busy"
            :disabled="typed !== store.me.username"
            @click="remove"
          />
        </template>
      </UModal>
    </section>
  </div>
</template>
