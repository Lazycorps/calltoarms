<script setup lang="ts">
import type { PlayerCard } from "#shared/types/api";
const { t } = useI18n();
const store = useMeStore();
const live = useLiveStore();
const copy = useCopy();
const { busy, run } = useAction();
const text = ref("");
const query = refDebounced(
  computed(() => text.value.trim()),
  250,
);
const results = ref<PlayerCard[] | null>(null);
watch(query, async (value) => {
  if (value.length < 2) return void (results.value = null);
  const found = await $fetch<PlayerCard[]>("/api/players/search", { query: { q: value } }).catch(
    () => [],
  );
  if (value === query.value) results.value = found;
});
const present = computed(() => live.friends.filter((friend) => friend.presence));
const absent = computed(() => live.friends.filter((friend) => !friend.presence));
const known = computed(
  () => new Set([...live.friends, ...live.outgoing, ...live.incoming].map((player) => player.id)),
);
const add = (id: string) =>
  run(async () => {
    await $fetch("/api/friends", { method: "POST", body: { id } });
    await live.loadFriends();
  }, t("friends.requested"));
const accept = (id: string) =>
  run(async () => {
    await $fetch(`/api/friends/${id}/accept`, { method: "POST" });
    await live.loadFriends();
  }, t("friends.accepted"));
const remove = (id: string) =>
  run(async () => {
    await $fetch(`/api/friends/${id}`, { method: "DELETE" });
    await live.loadFriends();
  });
const renew = () =>
  run(async () => {
    await $fetch("/api/me/friend-code", { method: "POST" });
    await store.load();
  }, t("friends.renewed"));
useHead({ title: () => `${t("friends.title")} - Calltoarms` });
</script>

<template>
  <div class="grid gap-8 pb-8 lg:grid-cols-[1.6fr_1fr] lg:gap-12">
    <div class="grid content-start gap-8">
      <h1 class="text-4xl font-semibold">{{ $t("friends.title") }}</h1>
      <section v-if="live.incoming.length">
        <SectionHead :title="$t('friends.requests')" />
        <ul class="divide-y divide-default">
          <PlayerRow v-for="player in live.incoming" :key="player.id" :player="player">
            <UButton
              size="sm"
              :label="$t('friends.accept')"
              :disabled="busy"
              @click="accept(player.id)"
            />
            <UButton
              size="sm"
              color="neutral"
              variant="ghost"
              :label="$t('friends.refuse')"
              :disabled="busy"
              @click="remove(player.id)"
            />
          </PlayerRow>
        </ul>
      </section>
      <section v-if="present.length">
        <SectionHead :title="$t('friends.online')" />
        <ul class="divide-y divide-default">
          <FriendRow v-for="friend in present" :key="friend.id" :friend="friend" />
        </ul>
      </section>
      <section v-if="absent.length">
        <SectionHead :title="$t('friends.offline')" />
        <ul class="divide-y divide-default">
          <FriendRow v-for="friend in absent" :key="friend.id" :friend="friend" />
        </ul>
      </section>
      <p v-if="live.ready && !live.friends.length" class="text-muted">{{ $t("friends.none") }}</p>
      <section v-if="live.outgoing.length">
        <SectionHead :title="$t('friends.sent')" />
        <ul class="divide-y divide-default">
          <PlayerRow v-for="player in live.outgoing" :key="player.id" :player="player">
            <UButton
              size="sm"
              color="neutral"
              variant="ghost"
              :label="$t('friends.cancelRequest')"
              :disabled="busy"
              @click="remove(player.id)"
            />
          </PlayerRow>
        </ul>
      </section>
    </div>

    <aside class="grid content-start gap-8 lg:pt-16">
      <section class="grid gap-3">
        <h2 class="text-2xl font-semibold">{{ $t("friends.link") }}</h2>
        <p class="text-muted">{{ $t("friends.linkHelp") }}</p>
        <div class="flex flex-wrap gap-2">
          <UButton
            icon="i-lucide-link"
            :label="$t('common.copy')"
            @click="copy(`/f/${store.me?.friendCode}`)"
          />
          <UButton
            color="neutral"
            variant="ghost"
            :label="$t('friends.renewLink')"
            :disabled="busy"
            @click="renew"
          />
        </div>
      </section>
      <section class="grid gap-2">
        <UInput
          v-model="text"
          size="lg"
          type="search"
          icon="i-lucide-search"
          :placeholder="$t('friends.search')"
          :aria-label="$t('friends.search')"
        />
        <ul v-if="results?.length" class="divide-y divide-default">
          <PlayerRow v-for="player in results" :key="player.id" :player="player">
            <UButton
              v-if="!known.has(player.id)"
              size="sm"
              variant="subtle"
              icon="i-lucide-user-plus"
              :label="$t('friends.add')"
              :disabled="busy"
              @click="add(player.id)"
            />
          </PlayerRow>
        </ul>
        <p v-else-if="results" class="text-muted">{{ $t("friends.noResults") }}</p>
      </section>
    </aside>
  </div>
</template>
