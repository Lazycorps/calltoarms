<script setup lang="ts">
import type { GameCard } from "#shared/types/api";
definePageMeta({ public: true });
const { t, te } = useI18n();
const store = useMeStore();
const route = useRoute();
const { data: trends } = await useFetch<GameCard[]>("/api/public/trends", { default: () => [] });
const error = computed(() => {
  const code = route.query.error;
  return typeof code === "string" && te(`errors.${code}`) ? t(`errors.${code}`) : null;
});
const steps = ["step1", "step2", "step3"] as const;
useSeoMeta({
  title: () => `Calltoarms, ${t("landing.title").toLowerCase()}`,
  description: () => t("landing.intro"),
  ogTitle: () => t("landing.title"),
  ogDescription: () => t("landing.intro"),
});
</script>

<template>
  <div class="grid gap-16 py-8 md:py-16">
    <section class="grid items-center gap-10 lg:grid-cols-[1.1fr_1fr]">
      <div class="grid gap-6">
        <UAlert v-if="error" color="error" variant="subtle" :title="error" />
        <h1 class="text-5xl leading-none font-semibold sm:text-7xl">{{ $t("landing.title") }}</h1>
        <p class="max-w-prose text-lg text-muted">{{ $t("landing.intro") }}</p>
        <div class="flex flex-wrap gap-3">
          <UButton v-if="store.me" size="xl" to="/home" :label="$t('landing.open')" />
          <template v-else>
            <UButton
              size="xl"
              to="/api/auth/login?provider=discord"
              external
              icon="i-simple-icons-discord"
              :label="$t('landing.discord')"
            />
            <UButton
              size="xl"
              to="/api/auth/login"
              external
              color="neutral"
              variant="subtle"
              :label="$t('landing.login')"
            />
          </template>
        </div>
      </div>
      <div v-if="trends.length" class="grid gap-3">
        <h2 class="text-xl font-semibold">{{ $t("landing.trending") }}</h2>
        <div class="grid grid-cols-4 gap-3">
          <NuxtLink
            v-for="game in trends.slice(0, 8)"
            :key="game.id"
            :to="`/g/${game.slug}`"
            :aria-label="game.name"
          >
            <GameCover :name="game.name" :cover-url="game.coverUrl" />
          </NuxtLink>
        </div>
      </div>
    </section>
    <section class="grid gap-8 border-t border-default pt-10 md:grid-cols-3">
      <div v-for="step in steps" :key="step">
        <h2 class="text-2xl font-semibold">{{ $t(`landing.${step}`) }}</h2>
        <p class="mt-1 text-muted">{{ $t(`landing.${step}Text`) }}</p>
      </div>
    </section>
  </div>
</template>
