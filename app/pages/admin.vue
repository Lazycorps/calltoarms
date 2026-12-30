<script setup lang="ts">
import type { GameCard, ReportDTO } from "#shared/types/api";
const store = useMeStore();
if (store.me?.role !== "admin") throw createError({ statusCode: 404, fatal: true });
const { t } = useI18n();
const { ago } = useFormat();
const confirm = useConfirm();
const { busy, run } = useAction();
const { data: reports, refresh } = await useFetch<ReportDTO[]>("/api/admin/reports", {
  default: () => [],
});
const { data: games, refresh: refreshGames } = await useFetch<
  { id: number; name: string; slug: string; players: number }[]
>("/api/admin/games", { default: () => [] });
const handle = (id: string, status: string) =>
  run(async () => {
    await $fetch(`/api/admin/reports/${id}`, { method: "PATCH", body: { status } });
    await refresh();
  });
async function suspend(
  what: "players" | "communities",
  { id, suspended }: { id: string; suspended: boolean },
  name: string,
) {
  if (!suspended && !(await confirm(t(`admin.suspendConfirm.${what}`, { name })))) return;
  await run(async () => {
    await $fetch(`/api/admin/${what}/${id}`, { method: "PATCH", body: { suspended: !suspended } });
    await refresh();
  });
}
async function removeMessage(id: number) {
  if (!(await confirm(t("chat.removeConfirm")))) return;
  await run(async () => {
    await $fetch(`/api/admin/messages/${id}`, { method: "DELETE" });
    await refresh();
  });
}
const merging = ref<{ id: number; name: string } | null>(null);
const target = ref<GameCard | null>(null);
const merge = () =>
  run(async () => {
    await $fetch("/api/admin/games/merge", {
      method: "POST",
      body: { fromId: merging.value!.id, toId: target.value!.id },
    });
    merging.value = null;
    target.value = null;
    await refreshGames();
  });
</script>

<template>
  <div class="grid gap-10 pb-10">
    <h1 class="text-4xl font-semibold">{{ $t("admin.title") }}</h1>
    <section>
      <SectionHead :title="$t('admin.reports')" />
      <p v-if="!reports.length" class="text-muted">{{ $t("admin.noReports") }}</p>
      <ul class="grid gap-3">
        <li v-for="item in reports" :key="item.id" class="grid gap-3 rounded-lg bg-muted p-4">
          <div class="flex flex-wrap items-center gap-3">
            <span class="font-semibold">
              {{ $t(`admin.kind.${item.kind}`) }}
              <NuxtLink v-if="item.target" :to="`/u/${item.target.username}`" class="underline">
                {{ item.target.displayName }}
              </NuxtLink>
              <template v-else>{{ item.community?.name ?? $t("admin.gone") }}</template>
            </span>
            <span>{{ $t(`report.reasons.${item.reason}`) }}</span>
            <UBadge
              variant="subtle"
              :color="item.status === 'open' ? 'primary' : 'neutral'"
              :label="$t(`admin.status.${item.status}`)"
            />
            <span class="text-sm text-muted">
              {{ $t("admin.reportedBy", { name: item.reporter?.displayName ?? "?" }) }},
              {{ ago(item.createdAt) }}
            </span>
          </div>
          <blockquote
            v-if="item.excerpt"
            class="border-l-2 border-accented pl-3 break-words whitespace-pre-line"
          >
            {{ item.excerpt }}
          </blockquote>
          <p v-if="item.kind === 'message' && item.community" class="text-sm text-muted">
            {{ $t("admin.inCommunity", { name: item.community.name }) }}
          </p>
          <p v-if="item.details" class="break-words whitespace-pre-line">{{ item.details }}</p>
          <div class="flex flex-wrap gap-2">
            <template v-if="item.status === 'open'">
              <UButton
                size="sm"
                :label="$t('admin.resolve')"
                :disabled="busy"
                @click="handle(item.id, 'resolved')"
              />
              <UButton
                size="sm"
                color="neutral"
                variant="subtle"
                :label="$t('admin.dismiss')"
                :disabled="busy"
                @click="handle(item.id, 'dismissed')"
              />
            </template>
            <UButton
              v-if="item.messageId"
              size="sm"
              color="error"
              variant="ghost"
              :label="$t('admin.removeMessage')"
              :disabled="busy"
              @click="removeMessage(item.messageId)"
            />
            <UButton
              v-if="item.target"
              size="sm"
              color="error"
              variant="ghost"
              :label="$t(item.target.suspended ? 'admin.restorePlayer' : 'admin.suspendPlayer')"
              :disabled="busy"
              @click="suspend('players', item.target, item.target.displayName)"
            />
            <UButton
              v-if="item.community"
              size="sm"
              color="error"
              variant="ghost"
              :label="
                $t(item.community.suspended ? 'admin.restoreCommunity' : 'admin.suspendCommunity')
              "
              :disabled="busy"
              @click="suspend('communities', item.community, item.community.name)"
            />
          </div>
        </li>
      </ul>
    </section>
    <section>
      <SectionHead :title="$t('admin.games')" />
      <p v-if="!games.length" class="text-muted">{{ $t("admin.noGames") }}</p>
      <ul class="divide-y divide-default">
        <li v-for="game in games" :key="game.id" class="flex items-center gap-3 py-2">
          <span class="grow truncate">{{ game.name }}</span>
          <span class="text-sm text-muted">{{
            $t("admin.players", { n: game.players }, game.players)
          }}</span>
          <UButton size="sm" variant="subtle" :label="$t('admin.merge')" @click="merging = game" />
        </li>
      </ul>
    </section>
    <PsnAccountPanel />
    <UModal
      :open="merging !== null"
      :title="$t('admin.mergeTitle', { name: merging?.name ?? '' })"
      @update:open="(open: boolean) => !open && (merging = null)"
    >
      <template #body><GamePicker v-model="target" /></template>
      <template #footer>
        <UButton :label="$t('admin.merge')" :disabled="!target" :loading="busy" @click="merge" />
      </template>
    </UModal>
  </div>
</template>
