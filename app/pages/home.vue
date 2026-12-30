<script setup lang="ts">
import type { GameChoice } from "#shared/types/api";
const store = useMeStore();
const live = useLiveStore();
const { start } = useCompose();
const present = computed(() =>
  live.friends
    .filter((friend) => friend.presence)
    .sort((a, b) => a.presence!.state.localeCompare(b.presence!.state)),
);
const planning = ref(false);
const { data: trends } = useLazyFetch<GameChoice[]>("/api/games/trends", { default: () => [] });
useHead({ title: "Calltoarms" });
</script>

<template>
  <div class="grid grid-cols-1 gap-10 pb-8">
    <h1 class="text-4xl font-semibold">
      {{ $t("home.hello", { name: store.me?.displayName ?? "" }) }}
    </h1>

    <div class="grid grid-cols-1 gap-10 lg:grid-cols-[1.5fr_1fr]">
      <section>
        <SectionHead :title="$t('home.calls')" />
        <USkeleton v-if="!live.ready && !live.failed" class="h-44" />
        <div v-else-if="live.calls.length" class="grid gap-3">
          <CallCard v-for="call in live.calls" :key="call.id" :call="call" />
        </div>
        <div v-else class="grid justify-items-start gap-4 rounded-lg bg-muted p-6">
          <p class="text-muted">{{ $t("home.noCalls") }}</p>
          <UButton size="lg" icon="i-lucide-chevrons-up" :label="$t('call.new')" @click="start()" />
        </div>
      </section>

      <div class="grid grid-cols-1 content-start gap-10">
        <section>
          <SectionHead :title="$t('home.friends')" />
          <ul v-if="present.length" class="divide-y divide-default">
            <FriendRow v-for="friend in present" :key="friend.id" :friend="friend" />
          </ul>
          <div v-else-if="live.ready" class="grid justify-items-start gap-3">
            <p class="text-muted">
              {{ live.friends.length ? $t("home.noFriendsOnline") : $t("home.noFriends") }}
            </p>
            <UButton
              v-if="!live.friends.length"
              to="/friends"
              variant="subtle"
              :label="$t('home.addFriends')"
            />
          </div>
        </section>
        <section>
          <SectionHead :title="$t('home.sessions')">
            <UButton variant="link" :label="$t('games.plan')" @click="planning = true" />
          </SectionHead>
          <div v-if="live.sessions.length" class="grid gap-2">
            <SessionCard v-for="item in live.sessions.slice(0, 4)" :key="item.id" :session="item" />
          </div>
          <p v-else-if="live.ready" class="text-muted">{{ $t("home.noSessions") }}</p>
        </section>
      </div>
    </div>

    <section v-if="trends.length">
      <SectionHead :title="$t('home.trending')">
        <UButton variant="link" to="/games" :label="$t('home.allGames')" />
      </SectionHead>
      <div class="cover-grid">
        <GameTile v-for="game in trends.slice(0, 12)" :key="game.id" :game="game" />
      </div>
    </section>
    <SessionForm v-model:open="planning" />
  </div>
</template>
