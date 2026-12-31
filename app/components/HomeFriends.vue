<script setup lang="ts">
/** Amis présents ; les absents et les demandes mènent à la page des amis */
const live = useLiveStore();
const { start } = useCompose();
const line = usePresenceLine();
const MAX = 7;
const present = computed(() =>
  live.friends
    .filter((friend) => friend.presence)
    .sort((a, b) => b.presence!.state.localeCompare(a.presence!.state)),
);
</script>

<template>
  <section>
    <SectionHead :title="$t('friends.title')">
      <UButton
        color="neutral"
        variant="ghost"
        icon="i-lucide-user-plus"
        to="/friends"
        :aria-label="$t('home.addFriends')"
      />
    </SectionHead>
    <UButton
      v-if="live.incoming.length"
      class="mb-3"
      block
      variant="subtle"
      icon="i-lucide-user-check"
      to="/friends"
      :label="$t('home.requests', { n: live.incoming.length }, live.incoming.length)"
    />
    <ul v-if="present.length" class="grid gap-1">
      <li v-for="friend in present.slice(0, MAX)" :key="friend.id" class="flex items-center gap-3">
        <NuxtLink
          :to="`/u/${friend.username}`"
          class="group flex min-w-0 grow items-center gap-3 py-1.5"
        >
          <PlayerAvatar :player="friend" :presence="friend.presence" />
          <span class="min-w-0">
            <span class="block truncate font-semibold group-hover:underline">
              {{ friend.displayName }}
            </span>
            <span class="block truncate text-sm text-muted">{{
              line(friend.presence!, true)
            }}</span>
          </span>
        </NuxtLink>
        <UButton
          variant="subtle"
          icon="i-lucide-chevrons-up"
          :aria-label="$t('home.callFriend', { name: friend.displayName })"
          @click="start({ friendIds: [friend.id], game: friend.presence?.game ?? undefined })"
        />
      </li>
    </ul>
    <p v-else-if="live.ready" class="text-muted">
      {{ live.friends.length ? $t("home.noFriendsOnline") : $t("home.noFriends") }}
    </p>
    <UButton
      v-if="live.ready && !live.friends.length"
      class="mt-3"
      to="/friends"
      variant="subtle"
      :label="$t('home.addFriends')"
    />
    <ULink
      v-else-if="live.friends.length"
      to="/friends"
      class="mt-3 inline-block font-medium text-primary underline underline-offset-2"
    >
      {{ $t("home.allFriends", { n: live.friends.length }) }}
    </ULink>
  </section>
</template>
