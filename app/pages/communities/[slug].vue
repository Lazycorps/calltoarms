<script setup lang="ts">
import type { CommunityDTO } from "#shared/types/api";
definePageMeta({ shell: "flush" });
const route = useRoute();
const { t } = useI18n();
const toast = useToast();
const confirm = useConfirm();
const reports = useReport();
const live = useLiveStore();
const { start } = useCompose();
const { busy, run } = useAction();
const slug = String(route.params.slug);
const url = `/api/communities/${slug}`;
const { data: community, error, refresh } = await useFetch<CommunityDTO>(url);
if (error.value) throw createError({ statusCode: 404, fatal: true });
const report = () => {
  settings.value = false;
  reports.open({ kind: "community", community: slug }, community.value?.name ?? "");
};

const channels = computed(() => community.value?.membership?.channels ?? []);
/** Un salon supprimé pendant la visite ramène au premier */
const channel = computed(
  () => channels.value.find((item) => item.id === route.query.salon) ?? channels.value[0],
);
/** Un appel s'adresse à toute la communauté : il s'affiche dans le premier salon */
const calls = computed(() =>
  channel.value?.id === channels.value[0]?.id
    ? live.calls.filter((call) => call.community?.slug === slug)
    : [],
);

const settings = ref(false);
/** Sur petit écran, les deux colonnes s'ouvrent par-dessus la discussion */
const columnOpen = ref(false);
const peopleOpen = ref(false);
const showPeople = useLocalStorage("community-people", true);
const large = useMediaQuery("(min-width: 64rem)");
const togglePeople = () => {
  if (large.value) showPeople.value = !showPeople.value;
  else peopleOpen.value = true;
};
watch(
  () => route.query.salon,
  () => (columnOpen.value = false),
);
const openSettings = () => {
  columnOpen.value = false;
  settings.value = true;
};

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
  <div v-if="community?.membership" class="flex h-full min-h-0">
    <aside class="hidden w-66 shrink-0 bg-muted md:block">
      <CommunityColumn
        :community="community"
        :channel="channel?.id"
        @settings="openSettings"
        @changed="refresh()"
      />
    </aside>

    <div class="flex min-w-0 grow flex-col">
      <header class="flex h-14 shrink-0 items-center gap-2 border-b border-default px-4 md:h-16">
        <UButton
          class="md:hidden"
          color="neutral"
          variant="ghost"
          icon="i-lucide-menu"
          :aria-label="$t('community.menu', { name: community.name })"
          @click="columnOpen = true"
        />
        <UIcon name="i-lucide-hash" class="hidden size-5 text-muted md:block" />
        <div class="min-w-0 grow">
          <p class="truncate text-lg leading-tight font-semibold">{{ channel?.name }}</p>
          <p class="truncate text-sm leading-tight text-muted md:hidden">{{ community.name }}</p>
        </div>
        <UButton
          icon="i-lucide-chevrons-up"
          :aria-label="$t('community.callGroup')"
          @click="start({ community: community.slug, game: community.game ?? undefined })"
        >
          <span class="hidden sm:inline">{{ $t("community.callGroup") }}</span>
        </UButton>
        <UButton
          color="neutral"
          variant="ghost"
          icon="i-lucide-users"
          :aria-label="$t('community.people')"
          :aria-pressed="large ? showPeople : undefined"
          @click="togglePeople"
        />
      </header>
      <ChatChannel
        v-if="channel"
        :key="channel.id"
        :channel="channel"
        :community="community"
        :calls="calls"
      />
    </div>

    <aside
      v-if="large && showPeople"
      :aria-label="$t('community.people')"
      class="w-62 shrink-0 overflow-y-auto border-l border-default px-4 py-5"
    >
      <CommunityPeople :community="community" @changed="refresh()" />
    </aside>

    <USlideover
      v-model:open="columnOpen"
      side="left"
      :title="community.name"
      :ui="{ content: 'max-w-xs', header: 'sr-only', body: 'p-0 sm:p-0' }"
    >
      <template #body>
        <CommunityColumn
          :community="community"
          :channel="channel?.id"
          @settings="openSettings"
          @changed="refresh()"
        />
      </template>
    </USlideover>
    <USlideover
      v-model:open="peopleOpen"
      :title="$t('community.people')"
      :ui="{ content: 'max-w-xs' }"
    >
      <template #body>
        <CommunityPeople :community="community" @changed="refresh()" />
      </template>
    </USlideover>
    <CommunitySettings
      v-model:open="settings"
      :community="community"
      :busy="busy"
      @changed="refresh()"
      @leave="leave"
      @destroy="destroy"
      @report="report"
    />
  </div>

  <div v-else-if="community" class="mx-auto grid w-full max-w-3xl gap-6 p-5 md:py-16">
    <header class="flex flex-wrap items-start gap-6">
      <GameCover
        v-if="community.game"
        class="w-28 shrink-0"
        :name="community.game.name"
        :cover-url="community.game.coverUrl"
      />
      <div class="grid min-w-0 flex-1 basis-64 justify-items-start gap-3">
        <h1 class="text-4xl font-semibold break-words">{{ community.name }}</h1>
        <CommunityFacts :community="community" />
        <p v-if="community.description" class="max-w-prose break-words whitespace-pre-line">
          {{ community.description }}
        </p>
        <div class="flex flex-wrap gap-2">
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
      </div>
    </header>
  </div>
</template>
