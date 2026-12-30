<script setup lang="ts">
import type { CommunityDTO, CommunityNotify } from "#shared/types/api";
import { canModerate } from "#shared/utils/community";
const route = useRoute();
const { t } = useI18n();
const store = useMeStore();
const toast = useToast();
const confirm = useConfirm();
const { busy, run } = useAction();
const slug = String(route.params.slug);
const url = `/api/communities/${slug}`;
const { data: community, error, refresh } = await useFetch<CommunityDTO>(url);
if (error.value) throw createError({ statusCode: 404, fatal: true });
const editing = ref(false);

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
  <div v-if="community" class="grid gap-8 pb-8">
    <header class="flex flex-wrap items-start gap-5">
      <GameCover
        v-if="community.game"
        class="w-20 shrink-0"
        :name="community.game.name"
        :cover-url="community.game.coverUrl"
      />
      <div class="grid min-w-0 flex-1 basis-64 gap-2">
        <h1 class="text-4xl font-semibold break-words">{{ community.name }}</h1>
        <CommunityFacts :community="community" />
        <p v-if="community.description" class="max-w-prose break-words whitespace-pre-line">
          {{ community.description }}
        </p>
      </div>
      <UButton
        v-if="!community.membership"
        size="lg"
        :label="$t('community.join')"
        :loading="busy"
        @click="join"
      />
      <UButton
        v-else-if="community.role === 'owner'"
        color="neutral"
        variant="subtle"
        icon="i-lucide-pencil"
        :label="$t('community.edit')"
        @click="editing = true"
      />
    </header>

    <div v-if="community.membership" class="grid gap-10 lg:grid-cols-[1.6fr_1fr] lg:gap-12">
      <div class="grid content-start gap-10">
        <CommunityPlay :community="community" />
        <CommunityPeople :community="community" @changed="refresh()" />
        <CommunityBans
          v-if="community.role && canModerate(community.role)"
          :slug="community.slug"
          :community-id="community.id"
        />
      </div>
      <aside class="grid content-start gap-10">
        <CommunityInvite :community="community" @changed="refresh()" />
        <section class="grid justify-items-start gap-4">
          <h2 class="text-2xl font-semibold">{{ $t("community.preferences") }}</h2>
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
          <USwitch
            :model-value="community.membership.notify !== 'none'"
            :label="$t('community.notify')"
            :description="$t('community.notifyHelp')"
            :disabled="busy"
            @update:model-value="(value) => save({ notify: value ? 'calls' : 'none' })"
          />
          <UButton
            v-if="community.role === 'owner'"
            color="error"
            variant="ghost"
            icon="i-lucide-trash-2"
            :label="$t('community.delete')"
            :disabled="busy"
            @click="destroy"
          />
          <UButton
            v-else
            color="neutral"
            variant="ghost"
            icon="i-lucide-log-out"
            :label="$t('community.leave')"
            :disabled="busy"
            @click="leave"
          />
        </section>
      </aside>
    </div>
    <CommunityForm v-model:open="editing" :community="community" @saved="refresh()" />
  </div>
</template>
