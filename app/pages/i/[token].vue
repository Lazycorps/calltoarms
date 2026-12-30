<script setup lang="ts">
import type { CommunityPreview } from "#shared/types/api";
definePageMeta({ public: true });
const route = useRoute();
const { t } = useI18n();
const store = useMeStore();
const { busy, run } = useAction();
const token = String(route.params.token);
const { data: community, error } = await useFetch<CommunityPreview>(
  `/api/public/communities/${token}`,
);
if (error.value) throw createError({ statusCode: 404, fatal: true });
const join = () =>
  run(async () => {
    const { slug } = await $fetch<{ slug: string }>("/api/communities/join", {
      method: "POST",
      body: { token },
    });
    await navigateTo(`/communities/${slug}`);
  });
const title = () => t("community.invites", { name: community.value?.name });
const description = () => community.value?.description ?? t("community.previewText");
useSeoMeta({
  title,
  ogTitle: title,
  description,
  ogDescription: description,
  ogImage: () => community.value?.game?.coverUrl ?? undefined,
  robots: "noindex",
});
</script>

<template>
  <article
    v-if="community"
    class="mx-auto grid max-w-2xl gap-6 py-8"
    :class="{ 'sm:grid-cols-[12rem_1fr]': community.game }"
  >
    <GameCover
      v-if="community.game"
      class="w-32 sm:w-full"
      :name="community.game.name"
      :cover-url="community.game.coverUrl"
    />
    <div class="grid content-start justify-items-start gap-5">
      <h1 class="text-4xl leading-tight font-semibold break-words">{{ community.name }}</h1>
      <CommunityFacts :community="community" />
      <p v-if="community.description" class="text-lg break-words whitespace-pre-line">
        {{ community.description }}
      </p>
      <ClientOnly>
        <UButton
          v-if="community.role"
          size="xl"
          :to="`/communities/${community.slug}`"
          :label="$t('community.open')"
        />
        <UButton
          v-else-if="store.me?.username"
          size="xl"
          :label="$t('community.join')"
          :loading="busy"
          @click="join"
        />
        <UButton
          v-else-if="store.loaded"
          size="xl"
          external
          :to="`/api/auth/login?returnTo=/i/${token}`"
          :label="$t('community.loginToJoin')"
        />
      </ClientOnly>
    </div>
  </article>
</template>
