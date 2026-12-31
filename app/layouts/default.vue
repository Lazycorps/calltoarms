<script setup lang="ts">
const { t } = useI18n();
const store = useMeStore();
const live = useLiveStore();
const { start } = useCompose();
const signedIn = computed(() => Boolean(store.me?.username));

/** Barre du bas, sur mobile : les sessions passent par le menu du compte */
const links = computed(() => [
  { to: "/home", icon: "i-lucide-house", label: t("nav.home") },
  { to: `/u/${store.me?.username}`, icon: "i-lucide-library-big", label: t("nav.me") },
  { to: "/friends", icon: "i-lucide-users", label: t("nav.friends"), badge: live.incoming.length },
  {
    to: "/communities",
    icon: "i-lucide-messages-square",
    label: t("nav.communities"),
    badge: live.chatBadge,
  },
]);
const account = computed(() => [
  [
    { label: t("nav.profile"), icon: "i-lucide-library-big", to: `/u/${store.me?.username}` },
    { label: t("nav.friends"), icon: "i-lucide-users", to: "/friends" },
    { label: t("nav.sessions"), icon: "i-lucide-calendar-days", to: "/sessions" },
    { label: t("nav.settings"), icon: "i-lucide-settings", to: "/settings" },
    ...(store.me?.role === "admin"
      ? [{ label: t("nav.admin"), icon: "i-lucide-shield", to: "/admin" }]
      : []),
  ],
  [
    {
      label: t("nav.logout"),
      icon: "i-lucide-log-out",
      onSelect: () => void store.leave("/api/auth/logout"),
    },
  ],
]);
const route = useRoute();
const shell = computed(() => route.meta.shell);
const width = computed(() => {
  if (shell.value === "full") return "";
  return shell.value ? "max-w-[90rem]" : "max-w-6xl";
});
/** Clé de traduction du titre, à côté des actions */
const heading = computed(() => route.meta.heading);

watch(signedIn, (value) => value && live.connect(), { immediate: import.meta.client });
</script>

<template>
  <div v-if="signedIn" class="min-h-dvh md:grid md:grid-cols-[5rem_minmax(0,1fr)]">
    <aside class="sticky top-0 z-30 hidden h-dvh md:block">
      <AppRail :account="account" />
    </aside>

    <div
      class="min-w-0"
      :class="
        shell === 'flush'
          ? 'flex h-[calc(100dvh-var(--bottom-bar)-env(safe-area-inset-bottom))] flex-col md:h-dvh'
          : 'pb-[calc(var(--bottom-bar)+env(safe-area-inset-bottom)+1rem)] md:pb-10'
      "
    >
      <header
        class="mx-auto flex h-14 w-full shrink-0 items-center gap-3 px-4 md:h-22 md:px-8"
        :class="[width, { 'md:hidden': shell && !heading, 'md:h-16': !heading }]"
      >
        <NuxtLink to="/home" class="md:hidden"><AppLogo compact /></NuxtLink>
        <h1 v-if="heading" class="hidden min-w-0 truncate text-4xl font-semibold md:block">
          {{ $t(heading) }}
        </h1>
        <div class="ml-auto flex shrink-0 items-center gap-2 md:gap-3">
          <AvailabilityButton />
          <UButton
            class="hidden md:inline-flex"
            icon="i-lucide-chevrons-up"
            :label="$t('call.new')"
            @click="start()"
          />
          <div class="flex items-center gap-2 md:hidden">
            <NotificationBell />
            <AccountMenu :items="account" />
          </div>
        </div>
      </header>
      <main
        class="w-full"
        :class="
          shell === 'flush' ? 'min-h-0 grow overflow-y-auto' : ['mx-auto px-4 md:px-8', width]
        "
      >
        <h1 v-if="heading" class="mb-5 text-3xl font-semibold md:hidden">{{ $t(heading) }}</h1>
        <UAlert
          v-if="live.failed"
          class="mb-6"
          color="warning"
          variant="subtle"
          :title="$t('common.loadFailed')"
          :actions="[{ label: $t('common.retry'), onClick: () => void live.loadAll() }]"
        />
        <slot />
      </main>
    </div>

    <nav
      :aria-label="$t('nav.main')"
      class="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 items-center border-t border-default bg-muted pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <template v-for="(link, index) in links" :key="link.to">
        <div v-if="index === 2" class="grid place-items-center">
          <UButton
            size="xl"
            square
            icon="i-lucide-chevrons-up"
            :aria-label="$t('call.new')"
            @click="start()"
          />
        </div>
        <NuxtLink
          :to="link.to"
          class="relative flex h-(--bottom-bar) flex-col items-center justify-center gap-1 text-[0.6875rem] text-muted"
          active-class="text-highlighted"
        >
          <UIcon :name="link.icon" class="size-5" />{{ link.label }}
          <span
            v-if="link.badge"
            class="absolute top-2 right-[calc(50%-1.1rem)] size-2 rounded-full bg-primary"
          />
        </NuxtLink>
      </template>
    </nav>
    <CallComposer />
  </div>

  <div v-else class="flex min-h-dvh flex-col">
    <header class="mx-auto flex h-16 w-full max-w-6xl items-center px-4 md:px-8">
      <NuxtLink to="/"><AppLogo /></NuxtLink>
    </header>
    <main class="mx-auto w-full max-w-6xl grow px-4 md:px-8"><slot /></main>
    <footer
      class="mx-auto flex w-full max-w-6xl flex-wrap gap-x-6 gap-y-2 px-4 py-8 text-sm text-muted md:px-8"
    >
      <NuxtLink to="/terms" class="hover:text-default">{{ $t("welcome.readTerms") }}</NuxtLink>
      <NuxtLink to="/privacy" class="hover:text-default">{{ $t("welcome.readPrivacy") }}</NuxtLink>
      <span class="ml-auto">{{ $t("games.source") }}</span>
    </footer>
  </div>
</template>
