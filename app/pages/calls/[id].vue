<script setup lang="ts">
import type { CallDTO } from "#shared/types/api";
const route = useRoute();
const { t } = useI18n();
const copy = useCopy();
const live = useLiveStore();
const { busy, run } = useAction();
const id = computed(() => String(route.params.id));
const { data: call, error, refresh } = await useFetch<CallDTO>(() => `/api/calls/${id.value}`);
if (error.value) throw createError({ statusCode: 404, fatal: true });
useLiveRefresh(["call"], refresh, () => id.value);
const planning = ref(false);
const coming = computed(() =>
  (call.value?.players ?? [])
    .filter((player) => player.response === "joining" || player.response === "soon")
    .map((player) => player.id),
);
const act = (path: string, body?: object) =>
  run(async () => {
    await $fetch(`/api/calls/${id.value}/${path}`, { method: "POST", body });
    await Promise.all([refresh(), live.loadCalls()]);
  });
useHead({ title: () => `${call.value?.game.name ?? ""} - Calltoarms` });
</script>

<template>
  <article v-if="call" class="grid items-start gap-8 pb-8 sm:grid-cols-[14rem_1fr]">
    <NuxtLink :to="`/g/${call.game.slug}`" class="w-32 sm:w-full" :aria-label="call.game.name">
      <GameCover :name="call.game.name" :cover-url="call.game.coverUrl" />
    </NuxtLink>
    <div class="grid max-w-2xl gap-6">
      <div>
        <p class="text-muted">
          {{ call.isHost ? $t("call.yours") : $t("call.by", { name: call.host.displayName }) }}
        </p>
        <h1 class="text-5xl leading-none font-semibold">{{ call.game.name }}</h1>
      </div>
      <p v-if="call.message" class="text-lg break-words">{{ call.message }}</p>
      <CallSeats :call="call" />
      <template v-if="call.status === 'open'">
        <CallFuse :created-at="call.createdAt" :expires-at="call.expiresAt" />
        <div v-if="call.isHost" class="flex flex-wrap gap-2">
          <UButton
            icon="i-lucide-link"
            :label="$t('call.share')"
            @click="copy(`/c/${call.shareToken}`)"
          />
          <UButton
            color="neutral"
            variant="subtle"
            :label="$t('call.close')"
            :loading="busy"
            @click="act('close')"
          />
        </div>
        <CallAnswer
          v-else
          :current="call.myResponse"
          :full="call.slots !== null && call.taken >= call.slots"
          :busy="busy"
          @answer="(response) => act('respond', { response })"
        />
      </template>
      <div v-else class="grid justify-items-start gap-3">
        <p class="font-medium">{{ $t(`call.status.${call.status}`) }}</p>
        <UButton
          variant="subtle"
          icon="i-lucide-calendar-plus"
          :label="$t('call.plan')"
          @click="planning = true"
        />
      </div>
      <section v-if="call.players.length">
        <h2 class="text-2xl font-semibold">{{ $t("call.players") }}</h2>
        <ul class="divide-y divide-default">
          <PlayerRow
            v-for="player in call.players"
            :key="player.id"
            :player="player"
            :detail="t(`call.${player.response}`)"
          />
        </ul>
      </section>
    </div>
    <SessionForm v-model:open="planning" :initial-game="call.game" :invitee-ids="coming" />
  </article>
</template>
