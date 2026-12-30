<script setup lang="ts">
import { COMMUNITY_NOTIFY, type CommunityDTO, type CommunityNotify } from "#shared/types/api";
import { canModerate } from "#shared/utils/community";
const route = useRoute();
const { t } = useI18n();
const store = useMeStore();
const toast = useToast();
const confirm = useConfirm();
const reports = useReport();
const report = () =>
  reports.open({ kind: "community", community: slug }, community.value?.name ?? "");
const { busy, run } = useAction();
const slug = String(route.params.slug);
const url = `/api/communities/${slug}`;
const { data: community, error, refresh } = await useFetch<CommunityDTO>(url);
if (error.value) throw createError({ statusCode: 404, fatal: true });
const editing = ref(false);
const live = useLiveStore();
const tab = ref("chat");
/** L'en-tête se réduit pour que la discussion et sa saisie tiennent à l'écran */
const chatting = computed(() => tab.value === "chat" && !!community.value?.membership);
const calls = computed(() => live.calls.filter((call) => call.community?.slug === slug).length);
const tabs = computed(() => [
  { value: "chat", label: t("chat.title") },
  { value: "play", label: t("community.play"), badge: calls.value || undefined },
  { value: "people", label: t("community.people") },
  { value: "settings", label: t("community.settings") },
]);
const levels = COMMUNITY_NOTIFY.map((value) => ({
  value,
  label: t(`community.notifyLevel.${value}`),
}));
// Une notification ouvre un salon, même depuis un autre onglet de cette page
watch(
  () => route.query.salon,
  (value) => value && (tab.value = "chat"),
);

/** Départ voulu : le signal qui suit n'est pas une exclusion */
let leaving = false;
/** Exclu, ou communauté supprimée pendant la visite */
async function reload() {
  if (leaving) return;
  await refresh();
  if (leaving || error.value?.statusCode !== 404) return;
  toast.add({ title: t("community.lost"), color: "warning" });
  await navigateTo("/communities");
}
useLiveRefresh(["community"], reload, () => community.value?.id ?? "");
// Un ami montre sa présence partout, même sans accord donné à la communauté
useLiveRefresh(["presence"], reload);

const join = () =>
  run(async () => {
    await $fetch(`${url}/membership`, { method: "POST" });
    await refresh();
  });
const save = (changes: { showPresence?: boolean; notify?: CommunityNotify }) =>
  run(async () => {
    await $fetch(`${url}/membership`, { method: "PATCH", body: changes });
    await refresh();
  });
async function leave() {
  if (!(await confirm(t("community.leaveConfirm", { name: community.value?.name })))) return;
  leaving = true;
  leaving = await run(async () => {
    await $fetch(`${url}/membership`, { method: "DELETE" });
    await navigateTo("/communities");
  });
}
async function destroy() {
  if (!(await confirm(t("community.deleteConfirm", { name: community.value?.name })))) return;
  leaving = true;
  leaving = await run(async () => {
    await $fetch(url, { method: "DELETE" });
    await navigateTo("/communities");
  }, t("community.deleted"));
}
useHead({ title: () => `${community.value?.name ?? ""} - Calltoarms` });
</script>

<template>
  <div v-if="community" class="grid grid-cols-1" :class="chatting ? 'gap-4' : 'gap-8 pb-8'">
    <header class="flex flex-wrap items-start gap-5">
      <GameCover
        v-if="community.game && !chatting"
        class="w-20 shrink-0"
        :name="community.game.name"
        :cover-url="community.game.coverUrl"
      />
      <div class="grid min-w-0 flex-1 basis-64 gap-2">
        <h1 class="font-semibold" :class="chatting ? 'truncate text-3xl' : 'text-4xl break-words'">
          {{ community.name }}
        </h1>
        <CommunityFacts :community="community" />
        <p
          v-if="community.description && !chatting"
          class="max-w-prose break-words whitespace-pre-line"
        >
          {{ community.description }}
        </p>
      </div>
      <div v-if="!community.membership" class="flex flex-wrap gap-2">
        <UButton size="lg" :label="$t('community.join')" :loading="busy" @click="join" />
        <UButton
          size="lg"
          color="neutral"
          variant="ghost"
          icon="i-lucide-flag"
          :label="$t('player.report')"
          @click="report"
        />
      </div>
      <UButton
        v-else-if="community.role === 'owner' && !chatting"
        color="neutral"
        variant="subtle"
        icon="i-lucide-pencil"
        :label="$t('community.edit')"
        @click="editing = true"
      />
    </header>

    <template v-if="community.membership">
      <UTabs
        v-model="tab"
        :items="tabs"
        :content="false"
        variant="link"
        :ui="{ trigger: 'max-[24rem]:px-1 max-[24rem]:text-xs' }"
      />
      <CommunityChat v-if="tab === 'chat'" :community="community" />
      <CommunityPlay v-else-if="tab === 'play'" class="max-w-3xl" :community="community" />
      <div v-else-if="tab === 'people'" class="grid gap-10 lg:grid-cols-[1.6fr_1fr] lg:gap-12">
        <div class="grid content-start gap-10">
          <CommunityPeople :community="community" @changed="refresh()" />
          <CommunityBans
            v-if="community.role && canModerate(community.role)"
            :slug="community.slug"
            :community-id="community.id"
          />
        </div>
        <CommunityInvite class="content-start" :community="community" @changed="refresh()" />
      </div>
      <section v-else class="grid max-w-xl grid-cols-1 justify-items-start gap-6">
        <USwitch
          :model-value="community.membership.showPresence"
          :label="$t('community.showPresence')"
          :description="
            $t(
              store.me?.presenceVisibility === 'nobody'
                ? 'community.presenceOff'
                : 'community.showPresenceHelp',
            )
          "
          :disabled="busy"
          @update:model-value="(value) => save({ showPresence: value })"
        />
        <UFormField
          class="w-full"
          :label="$t('community.notify')"
          :help="$t('community.notifyHelp')"
        >
          <USelect
            class="w-full"
            :model-value="community.membership.notify"
            :items="levels"
            :disabled="busy"
            @update:model-value="(value) => save({ notify: value })"
          />
        </UFormField>
        <UButton
          v-if="community.role === 'owner'"
          color="error"
          variant="ghost"
          icon="i-lucide-trash-2"
          :label="$t('community.delete')"
          :disabled="busy"
          @click="destroy"
        />
        <div v-else class="flex flex-wrap gap-2">
          <UButton
            color="neutral"
            variant="ghost"
            icon="i-lucide-log-out"
            :label="$t('community.leave')"
            :disabled="busy"
            @click="leave"
          />
          <UButton
            color="neutral"
            variant="ghost"
            icon="i-lucide-flag"
            :label="$t('community.report')"
            @click="report"
          />
        </div>
      </section>
    </template>
    <CommunityForm v-model:open="editing" :community="community" @saved="refresh()" />
  </div>
</template>
