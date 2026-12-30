<script setup lang="ts">
const { t } = useI18n();
const store = useMeStore();
const live = useLiveStore();
const { start } = useCompose();
const signedIn = computed(() => Boolean(store.me?.username));

const links = computed(() => [
  { to: "/home", icon: "i-lucide-house", label: t("nav.home") },
  { to: "/games", icon: "i-lucide-gamepad-2", label: t("nav.games") },
  { to: "/friends", icon: "i-lucide-users", label: t("nav.friends"), badge: live.incoming.length },
  {
    to: "/communities",
    icon: "i-lucide-messages-square",
    label: t("nav.communities"),
    badge: live.chatBadge,
  },
]);
const sessions = computed(() => ({
  to: "/sessions",
  icon: "i-lucide-calendar-days",
  label: t("nav.sessions"),
}));
/** Sur mobile, la barre est pleine : bibliothèque et sessions passent par le menu du compte */
const library = computed(() => ({
  to: `/u/${store.me?.username}/library`,
  icon: "i-lucide-library-big",
  label: t("hub.mine"),
}));
const sideLinks = computed(() => [
  ...links.value.slice(0, 2),
  { ...library.value, badge: 0 },
  ...links.value.slice(2),
  { ...sessions.value, badge: 0 },
]);
const account = computed(() => [
  [
    { label: t("nav.profile"), icon: "i-lucide-user", to: `/u/${store.me?.username}` },
    library.value,
    sessions.value,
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

watch(signedIn, (value) => value && live.connect(), { immediate: import.meta.client });
</script>

<template>
  <div v-if="signedIn" class="min-h-dvh md:grid md:grid-cols-[13.5rem_1fr]">
    <aside class="sticky top-0 hidden h-dvh flex-col gap-6 border-r border-default p-4 md:flex">
      <NuxtLink to="/home" class="px-2 pt-1"><AppLogo /></NuxtLink>
      <UButton
        size="lg"
        icon="i-lucide-chevrons-up"
        :label="$t('call.new')"
        block
        @click="start()"
      />
      <nav :aria-label="$t('nav.main')" class="grid gap-1">
        <NuxtLink
          v-for="link in sideLinks"
          :key="link.to"
          :to="link.to"
          class="flex items-center gap-3 rounded-md px-3 py-2 font-medium text-muted hover:bg-elevated/60 hover:text-default"
          active-class="bg-elevated text-highlighted"
        >
          <UIcon :name="link.icon" class="size-5" />
          <span class="grow">{{ link.label }}</span>
          <UBadge v-if="link.badge" size="sm" :label="link.badge" />
        </NuxtLink>
      </nav>
    </aside>

    <div class="min-w-0 pb-[calc(var(--bottom-bar)+env(safe-area-inset-bottom)+1rem)] md:pb-10">
      <header class="flex h-14 items-center gap-2 px-4 md:px-8">
        <NuxtLink to="/home" class="md:hidden"><AppLogo compact /></NuxtLink>
        <div class="ml-auto flex items-center gap-2">
          <AvailabilityButton />
          <NotificationBell />
          <UDropdownMenu :items="account" :content="{ align: 'end' }">
            <button
              type="button"
              class="rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              :aria-label="$t('nav.account')"
            >
              <UAvatar
                :src="store.me?.avatarUrl ?? undefined"
                :alt="store.me?.displayName ?? ''"
                size="md"
              />
            </button>
          </UDropdownMenu>
        </div>
      </header>
      <main class="mx-auto w-full max-w-6xl px-4 md:px-8">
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
