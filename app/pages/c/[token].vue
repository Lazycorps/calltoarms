<script setup lang="ts">
import type { GameCard, PlayerCard } from "#shared/types/api";
definePageMeta({ public: true });
interface Preview {
  host: PlayerCard;
  game: GameCard;
  message: string | null;
  slots: number | null;
  taken: number;
  status: "open" | "closed" | "expired";
}
const route = useRoute();
const { t } = useI18n();
const store = useMeStore();
const { busy, run } = useAction();
const token = String(route.params.token);
const { data: call, error } = await useFetch<Preview>(`/api/public/calls/${token}`);
if (error.value) throw createError({ statusCode: 404, fatal: true });
const full = computed(
  () =>
    call.value !== undefined && call.value.slots !== null && call.value.taken >= call.value.slots,
);
const isHost = computed(() => store.me?.id === call.value?.host.id);
const answer = (response: string) =>
  run(async () => {
    const { id } = await $fetch<{ id: string }>("/api/calls/join", {
      method: "POST",
      body: { token, response },
    });
    await navigateTo(response === "declined" ? "/home" : `/calls/${id}`);
  });
const title = () =>
  t("call.invites", { name: call.value?.host.displayName, game: call.value?.game.name });
useSeoMeta({
  title,
  ogTitle: title,
  description: () => call.value?.message ?? t("call.previewText"),
  ogDescription: () => call.value?.message ?? t("call.previewText"),
  ogImage: () => call.value?.game.coverUrl ?? undefined,
  robots: "noindex",
});
</script>

<template>
  <article v-if="call" class="mx-auto grid max-w-2xl gap-6 py-8 sm:grid-cols-[12rem_1fr]">
    <GameCover class="w-32 sm:w-full" :name="call.game.name" :cover-url="call.game.coverUrl" />
    <div class="grid content-start justify-items-start gap-5">
      <h1 class="text-4xl leading-tight font-semibold">
        {{ $t("call.invites", { name: call.host.displayName, game: call.game.name }) }}
      </h1>
      <p v-if="call.message" class="text-lg break-words">{{ call.message }}</p>
      <p class="text-muted">
        {{
          call.slots === null
            ? $t("call.coming", { n: call.taken }, call.taken)
            : $t("call.seats", { taken: call.taken, slots: call.slots })
        }}
      </p>
      <p v-if="call.status !== 'open'" class="font-medium">{{ $t("call.over") }}</p>
      <ClientOnly v-else>
        <UButton v-if="isHost" to="/home" :label="$t('landing.open')" />
        <CallAnswer
          v-else-if="store.me?.username"
          :current="null"
          :full="full"
          :busy="busy"
          @answer="answer"
        />
        <UButton
          v-else-if="store.loaded"
          size="xl"
          external
          :to="`/api/auth/login?returnTo=/c/${token}`"
          :label="$t('call.loginToJoin')"
        />
      </ClientOnly>
    </div>
  </article>
</template>
