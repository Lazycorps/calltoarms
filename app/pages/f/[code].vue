<script setup lang="ts">
import type { PlayerCard, Relation } from "#shared/types/api";
definePageMeta({ public: true });
const route = useRoute();
const { t } = useI18n();
const store = useMeStore();
const live = useLiveStore();
const { busy, run } = useAction();
const code = String(route.params.code);
const { data, error, refresh } = await useFetch<{ player: PlayerCard; relation: Relation }>(
  `/api/public/friends/${code}`,
);
if (error.value) throw createError({ statusCode: 404, fatal: true });
const name = computed(() => data.value?.player.displayName ?? "");
const add = () =>
  run(async () => {
    await $fetch("/api/friends", { method: "POST", body: { friendCode: code } });
    await Promise.all([refresh(), live.loadFriends()]);
  });
useSeoMeta({
  title: () => t("friends.inviteTitle", { name: name.value }),
  ogTitle: () => t("friends.inviteTitle", { name: name.value }),
  ogDescription: () => t("landing.intro"),
  robots: "noindex",
});
</script>

<template>
  <div v-if="data" class="mx-auto grid max-w-lg justify-items-start gap-5 py-10">
    <UAvatar :src="data.player.avatarUrl ?? undefined" :alt="name" size="3xl" />
    <h1 class="text-4xl leading-tight font-semibold">{{ $t("friends.inviteTitle", { name }) }}</h1>
    <p class="text-muted">{{ $t("landing.intro") }}</p>
    <ClientOnly>
      <template v-if="store.me?.username">
        <UButton
          v-if="data.relation === 'none' || data.relation === 'incoming'"
          size="xl"
          icon="i-lucide-user-plus"
          :label="$t('friends.add')"
          :loading="busy"
          @click="add"
        />
        <UButton
          v-else
          size="xl"
          variant="subtle"
          to="/friends"
          :label="
            data.relation === 'friend'
              ? $t('friends.accepted')
              : data.relation === 'self'
                ? $t('nav.friends')
                : $t('friends.requested')
          "
        />
      </template>
      <UButton
        v-else-if="store.loaded"
        size="xl"
        external
        :to="`/api/auth/login?returnTo=/f/${code}`"
        :label="$t('friends.loginToAdd')"
      />
    </ClientOnly>
  </div>
</template>
