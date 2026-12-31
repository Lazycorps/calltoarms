<script setup lang="ts">
import type { GameCard, GameFriendDTO } from "#shared/types/api";
/** Où en sont les amis sur ce jeu ; `rival` : celui à qui l'on se compare */
const props = defineProps<{
  game: GameCard;
  friends: GameFriendDTO[];
  rival?: string;
  comparable: boolean;
}>();
const { t } = useI18n();
const live = useLiveStore();
const { start } = useCompose();
const { hours } = useFormat();
const MAX = 6;
const all = ref(false);
const shown = computed(() => (all.value ? props.friends : props.friends.slice(0, MAX)));
const isPlaying = (id: string) => {
  const presence = live.friends.find((friend) => friend.id === id)?.presence;
  return presence?.state === "playing" && presence.game?.id === props.game.id;
};
const names = computed(() =>
  props.friends.length > 3
    ? t("games.theseFriends", { n: props.friends.length })
    : new Intl.ListFormat("fr").format(props.friends.map((friend) => friend.displayName)),
);
const percent = ({ achievements: progress }: GameFriendDTO) =>
  progress ? (progress.unlocked / progress.total) * 100 : 0;
</script>

<template>
  <section>
    <h2 class="pb-3 text-2xl font-semibold">{{ $t("games.friendsWho") }}</h2>
    <ul class="divide-y divide-default border-y border-default">
      <li v-for="friend in shown" :key="friend.id" class="flex items-center gap-3 py-3">
        <NuxtLink :to="`/u/${friend.username}`" tabindex="-1" aria-hidden="true">
          <UAvatar :src="friend.avatarUrl ?? undefined" :alt="friend.displayName" size="lg" />
        </NuxtLink>
        <div class="grid min-w-0 grow gap-1">
          <p class="flex items-baseline justify-between gap-3">
            <NuxtLink :to="`/u/${friend.username}`" class="truncate font-medium hover:underline">
              {{ friend.displayName }}
            </NuxtLink>
            <span class="shrink-0 text-sm text-muted">
              {{ $t("games.playtimeShort", { h: hours(friend.playtimeMinutes) }) }}
            </span>
          </p>
          <template v-if="friend.achievements">
            <span class="h-1 overflow-hidden rounded-full bg-elevated" aria-hidden="true">
              <span class="block h-full bg-secondary" :style="{ width: `${percent(friend)}%` }" />
            </span>
            <span class="text-sm text-muted">
              {{
                $t("hub.progress", {
                  n: friend.achievements.unlocked,
                  total: friend.achievements.total,
                })
              }}
            </span>
          </template>
          <span v-if="isPlaying(friend.id)" class="text-sm font-medium text-secondary">
            {{ $t("hub.now") }}
          </span>
        </div>
        <UButton
          v-if="comparable && friend.achievements"
          color="neutral"
          :variant="rival === friend.username ? 'solid' : 'subtle'"
          icon="i-lucide-scale"
          :to="{ query: rival === friend.username ? {} : { with: friend.username } }"
          :aria-label="$t('compare.withFriend', { name: friend.displayName })"
          :aria-pressed="rival === friend.username"
        />
      </li>
    </ul>
    <div class="mt-3 grid gap-2">
      <UButton
        v-if="friends.length > shown.length"
        color="neutral"
        variant="ghost"
        block
        :label="$t('games.moreFriends', { n: friends.length - shown.length })"
        @click="all = true"
      />
      <UButton
        color="neutral"
        variant="subtle"
        block
        icon="i-lucide-chevrons-up"
        :label="$t('games.callThem', { names })"
        @click="start({ game, friendIds: friends.map((friend) => friend.id) })"
      />
    </div>
  </section>
</template>
