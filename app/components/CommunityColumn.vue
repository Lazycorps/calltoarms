<script setup lang="ts">
import type { CommunityDTO } from "#shared/types/api";
/** Colonne de gauche d'une communauté : ce qui se joue, ce qui vient, les salons */
const props = defineProps<{ community: CommunityDTO; channel?: string }>();
const emit = defineEmits<{ settings: []; changed: [] }>();
const { t } = useI18n();
const live = useLiveStore();
const { dateTime } = useFormat();
const { plan } = useCompose();
const inviting = ref(false);
const isHere = (item: { community: { slug: string } | null }) =>
  item.community?.slug === props.community.slug;
const calls = computed(() => live.calls.filter(isHere));
const sessions = computed(() => live.sessions.filter(isHere));
const detail = (item: (typeof sessions.value)[number]) => {
  if (!item.startsAt) return t("community.voting", { n: item.slots.length }, item.slots.length);
  const going = item.participants.filter((player) => player.status === "going").length;
  return `${dateTime(item.startsAt)}, ${t("sessions.goingCount", { n: going }, going)}`;
};
</script>

<template>
  <div class="flex h-full flex-col">
    <header class="flex items-start gap-2 px-5 pt-5 pb-3">
      <h1 class="min-w-0 grow text-2xl leading-tight font-semibold break-words">
        {{ community.name }}
      </h1>
      <UButton
        color="neutral"
        variant="ghost"
        icon="i-lucide-settings"
        :aria-label="$t('community.settings')"
        @click="emit('settings')"
      />
    </header>
    <div class="grid min-h-0 grow content-start gap-6 overflow-y-auto px-5 pb-5">
      <section v-if="calls.length">
        <ColumnHead :title="$t('community.now')" />
        <div class="grid gap-2">
          <CommunityCall v-for="call in calls" :key="call.id" :call="call" />
        </div>
      </section>
      <section>
        <ColumnHead :title="$t('community.upcoming')">
          <UButton
            size="sm"
            color="neutral"
            variant="ghost"
            icon="i-lucide-plus"
            :aria-label="$t('sessions.new')"
            @click="plan({ game: community.game, community: community.slug })"
          />
        </ColumnHead>
        <ul v-if="sessions.length" class="grid gap-2">
          <li v-for="item in sessions" :key="item.id">
            <NuxtLink :to="`/sessions/${item.id}`" class="group flex gap-3">
              <UIcon
                :name="item.startsAt ? 'i-lucide-calendar-days' : 'i-lucide-vote'"
                class="mt-1 size-4 shrink-0 text-muted"
              />
              <span class="min-w-0">
                <span class="block truncate font-medium group-hover:underline">
                  {{ item.title }}
                </span>
                <span class="block truncate text-sm text-muted">{{ detail(item) }}</span>
              </span>
            </NuxtLink>
          </li>
        </ul>
        <p v-else-if="live.ready" class="text-sm text-muted">{{ $t("community.noSessions") }}</p>
      </section>
      <CommunityChannels :community="community" :current="channel" />
    </div>
    <div class="p-3">
      <UButton
        block
        color="neutral"
        variant="outline"
        icon="i-lucide-user-plus"
        :label="$t('community.invitePlayers')"
        @click="inviting = true"
      />
    </div>
    <CommunityInvite v-model:open="inviting" :community="community" @changed="emit('changed')" />
  </div>
</template>
