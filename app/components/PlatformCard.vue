<script setup lang="ts">
import type {
  LinkedPlatform,
  PlatformAccountDTO,
  PsnLinkDTO,
  WowCharacterDTO,
} from "#shared/types/api";
import { UnlinkDialog } from "#components";
const props = defineProps<{
  platform: LinkedPlatform;
  account?: PlatformAccountDTO;
  available: boolean;
  /** Liaison PlayStation commencée */
  psnLink: PsnLinkDTO | null;
  /** Personnages du compte Battle.net */
  wowCharacters: WowCharacterDTO[];
}>();
const emit = defineEmits<{ changed: [] }>();
const { t } = useI18n();
const { ago } = useFormat();
const { busy, run } = useAction();
const { platformName, platformIcon } = usePlatforms();
const confirm = useConfirm();
const overlay = useOverlay();
const name = computed(() => platformName(props.platform));
const status = computed(() => props.account?.syncStatus);
const active = computed(() => ["ok", "pending", "error"].includes(status.value ?? ""));
const hasData = computed(() => Boolean(props.account?.games || props.account?.achievements));

const call = (path: string, options: { method: "POST" | "DELETE"; body?: object }) =>
  run(async () => {
    const url: string = `/api/platforms/accounts/${props.platform}${path}`;
    await $fetch<unknown>(url, options);
    emit("changed");
  });
const sync = () => call("/sync", { method: "POST" });
async function unlink() {
  // Blizzard interdit de garder les données d'un compte délié : pas de choix à proposer
  if (props.platform === "battlenet") return await erase();
  let choice: "keep" | "erase" | null = "erase";
  if (hasData.value) {
    const dialog = overlay.create(UnlinkDialog, {
      destroyOnClose: true,
      props: { account: props.account!, name: name.value },
    });
    choice = (await dialog.open().result) ?? null;
  }
  if (choice) await call("", { method: "DELETE", body: { keep: choice === "keep" } });
}
async function erase() {
  if (!(await confirm(t("settings.eraseConfirm", { name: name.value })))) return;
  await call("", { method: "DELETE", body: { keep: false } });
}
</script>

<template>
  <div class="grid gap-3 rounded-lg bg-muted p-4">
    <div class="flex items-center gap-3">
      <UIcon :name="platformIcon(platform)" class="size-6" />
      <h3 class="font-sans font-semibold">{{ name }}</h3>
      <span v-if="account" class="truncate text-muted">{{ account.displayName }}</span>
    </div>
    <template v-if="account">
      <p v-if="status === 'pending'" class="text-muted">{{ $t("settings.syncing") }}</p>
      <UAlert
        v-else-if="status === 'reconnect'"
        color="warning"
        variant="subtle"
        :title="$t('settings.expired', { name })"
        :description="$t('settings.dataKept')"
      />
      <p v-else-if="status === 'unlinked'">{{ $t("settings.unlinkedInfo") }}</p>
      <UAlert
        v-else-if="account.isPrivate"
        color="warning"
        variant="subtle"
        :title="$t('settings.private', { name })"
        :description="$t(`settings.${platform}Public`)"
      />
      <p v-else-if="status === 'error'" class="text-error">{{ $t("settings.syncError") }}</p>
      <p v-if="platform === 'battlenet'" class="text-muted">
        {{ $t("wow.count", { n: wowCharacters.length }, wowCharacters.length) }}
      </p>
      <p v-else-if="account.lastSyncAt && status !== 'pending'" class="text-muted">
        {{ $t("settings.synced", { n: account.games, date: ago(account.lastSyncAt) }) }}
        {{ $t("settings.syncedAchievements", { n: account.achievements }) }}
      </p>
      <WowPicker
        v-if="platform === 'battlenet' && active && wowCharacters.length > 1"
        :characters="wowCharacters"
        @changed="emit('changed')"
      />
      <PsnLinkForm
        v-if="platform === 'playstation' && !active && available"
        :pending="psnLink"
        @changed="emit('changed')"
      />
      <div class="flex flex-wrap gap-2">
        <UButton
          v-if="active"
          variant="subtle"
          icon="i-lucide-refresh-cw"
          :label="$t('settings.sync')"
          :disabled="busy || status === 'pending'"
          @click="sync"
        />
        <UButton
          v-if="available && platform === 'battlenet' && active"
          external
          color="neutral"
          variant="subtle"
          to="/api/platforms/battlenet/link"
          :icon="platformIcon(platform)"
          :label="$t('wow.refresh')"
        />
        <UButton
          v-if="!active && available && platform !== 'playstation'"
          external
          :to="`/api/platforms/${platform}/link`"
          :icon="platformIcon(platform)"
          :label="$t('settings.reconnect', { name })"
        />
        <UButton
          v-if="status === 'unlinked'"
          color="error"
          variant="ghost"
          :label="$t('settings.erase')"
          :disabled="busy"
          @click="erase"
        />
        <UButton
          v-else
          color="neutral"
          variant="ghost"
          :label="$t('settings.unlink')"
          :disabled="busy"
          @click="unlink"
        />
      </div>
    </template>
    <template v-else>
      <p class="text-muted">{{ $t(`settings.${platform}Intro`) }}</p>
      <p>{{ $t(`settings.${platform}Public`) }}</p>
      <PsnLinkForm
        v-if="platform === 'playstation'"
        :pending="psnLink"
        @changed="emit('changed')"
      />
      <UButton
        v-else
        class="justify-self-start"
        external
        :to="`/api/platforms/${platform}/link`"
        :icon="platformIcon(platform)"
        :label="$t('settings.link', { name })"
      />
    </template>
  </div>
</template>
