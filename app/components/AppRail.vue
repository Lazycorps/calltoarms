<script setup lang="ts">
import type { DropdownMenuItem } from "@nuxt/ui";
/** Barre de gauche : les espaces du joueur, puis ses communautés */
defineProps<{ account: DropdownMenuItem[][] }>();
const { t } = useI18n();
const store = useMeStore();
const live = useLiveStore();
const { communities, load } = useCommunities();
onMounted(load);
useLiveRefresh(["community"], load);

const route = useRoute();
const mine = computed(() => `/u/${store.me?.username}`.toLowerCase());
/** Le pseudo d'une adresse peut être écrit en minuscules */
const isActive = (to: string) =>
  to.startsWith("/u/")
    ? `${route.path.toLowerCase()}/`.startsWith(`${mine.value}/`)
    : route.path === to;
const links = computed(() => [
  { to: "/home", icon: "i-lucide-house", label: t("nav.home"), badge: live.incoming.length },
  { to: `/u/${store.me?.username}`, icon: "i-lucide-library-big", label: t("nav.me"), badge: 0 },
]);
</script>

<template>
  <div class="flex h-dvh flex-col items-center gap-4 bg-night-975 py-4">
    <NuxtLink
      to="/home"
      class="rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
      ><AppLogo compact
    /></NuxtLink>
    <nav
      :aria-label="$t('nav.main')"
      class="flex min-h-0 w-full grow flex-col items-center gap-3 overflow-y-auto px-2 [scrollbar-width:none]"
    >
      <ul class="grid w-full gap-1">
        <li v-for="link in links" :key="link.to">
          <NuxtLink
            :to="link.to"
            class="relative grid justify-items-center gap-1 rounded-md py-2 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-primary"
            :class="
              isActive(link.to)
                ? 'bg-elevated text-highlighted'
                : 'text-muted hover:bg-elevated/60 hover:text-default'
            "
            :aria-current="isActive(link.to) ? 'page' : undefined"
          >
            <UIcon :name="link.icon" class="size-5" />{{ link.label }}
            <UBadge
              v-if="link.badge"
              size="sm"
              class="absolute top-1 right-2 rounded-full"
              :label="link.badge"
            />
          </NuxtLink>
        </li>
      </ul>
      <hr class="w-9 shrink-0 border-accented" />
      <ul class="grid justify-items-center gap-3.5 pt-2 pb-2">
        <li v-for="item in communities" :key="item.slug">
          <UTooltip :text="item.name" :content="{ side: 'right' }">
            <NuxtLink
              :to="`/communities/${item.slug}`"
              class="relative grid size-12 place-items-center rounded-xl font-display text-xl font-semibold text-white outline-offset-3 hover:brightness-115 focus-visible:outline-2 focus-visible:outline-primary"
              active-class="outline-2 outline-white"
              :style="{ backgroundColor: tintOf(item.slug) }"
            >
              <span aria-hidden="true">{{ initialsOf(item.name) }}</span>
              <span class="sr-only">{{ item.name }}</span>
              <UBadge
                v-if="live.badgeOf(item.slug)"
                size="sm"
                class="absolute -top-1.5 -right-1.5 rounded-full font-sans"
                :label="live.badgeOf(item.slug)"
              />
            </NuxtLink>
          </UTooltip>
        </li>
        <li>
          <UTooltip :text="$t('community.find')" :content="{ side: 'right' }">
            <NuxtLink
              to="/communities"
              class="grid size-12 place-items-center rounded-xl border border-dashed border-accented text-muted hover:border-muted hover:text-default focus-visible:outline-2 focus-visible:outline-primary"
              exact-active-class="border-muted text-highlighted"
              :aria-label="$t('community.find')"
            >
              <UIcon name="i-lucide-plus" class="size-5" />
            </NuxtLink>
          </UTooltip>
        </li>
      </ul>
    </nav>
    <NotificationBell side="right" />
    <AccountMenu :items="account" side="right" />
  </div>
</template>
