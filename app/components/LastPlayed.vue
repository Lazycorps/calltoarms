<script setup lang="ts">
import type { LibraryEntry, PlayerCard, PresenceDTO } from "#shared/types/api";
/** Dernier jeu lancé, en grand, avec de quoi rejoindre le joueur */
const props = defineProps<{
  entry: LibraryEntry;
  presence: PresenceDTO | null;
  player: PlayerCard;
  isSelf: boolean;
}>();
const { hours, ago } = useFormat();
const { start } = useCompose();
const playing = computed(
  () => props.presence?.state === "playing" && props.presence.game?.id === props.entry.id,
);
const join = () =>
  start({ game: props.entry, ...(props.isSelf ? {} : { friendId: props.player.id }) });
</script>

<template>
  <article class="flex gap-5 sm:gap-7">
    <GameCover
      class="w-28 shrink-0 self-start sm:w-44"
      :name="entry.name"
      :cover-url="entry.coverUrl"
    />
    <div class="grid min-w-0 grow content-center gap-3">
      <p v-if="playing" class="flex items-center gap-2 font-medium text-secondary">
        <span class="size-2 rounded-full bg-secondary" aria-hidden="true" />{{ $t("hub.now") }}
      </p>
      <p v-else-if="entry.lastPlayedAt" class="text-muted">
        {{ $t("games.lastPlayed", { date: ago(entry.lastPlayedAt) }) }}
      </p>
      <h2 class="text-3xl leading-none font-semibold sm:text-5xl">
        <NuxtLink
          :to="{ path: `/g/${entry.slug}`, query: isSelf ? undefined : { with: player.username } }"
          class="hover:underline"
          >{{ entry.name }}</NuxtLink
        >
      </h2>
      <p class="text-lg">{{ $t("games.playtime", { h: hours(entry.playtimeMinutes) }) }}</p>
      <AchievementBar
        v-if="entry.achievements"
        class="max-w-md"
        :progress="entry.achievements"
        :label="
          $t('hub.progress', {
            n: entry.achievements.unlocked,
            total: entry.achievements.total,
          })
        "
      />
      <FinishedText :game="entry" />
      <UButton
        class="justify-self-start"
        icon="i-lucide-chevrons-up"
        :label="$t(isSelf ? 'call.new' : 'hub.join')"
        @click="join"
      />
    </div>
  </article>
</template>
