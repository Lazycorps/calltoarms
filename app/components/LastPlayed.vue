<script setup lang="ts">
import type { LibraryEntry, PlayerCard, PresenceDTO } from "#shared/types/api";
/** Dernier jeu lancé, avec de quoi rejoindre le joueur */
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
const link = computed(() => ({
  path: `/g/${props.entry.slug}`,
  query: props.isSelf ? undefined : { with: props.player.username },
}));
const join = () =>
  start({ game: props.entry, ...(props.isSelf ? {} : { friendIds: [props.player.id] }) });
</script>

<template>
  <section class="flex gap-5">
    <NuxtLink :to="link" class="w-24 shrink-0 sm:w-32" tabindex="-1" aria-hidden="true">
      <GameCover :name="entry.name" :cover-url="entry.coverUrl" />
    </NuxtLink>
    <div class="grid min-w-0 grow content-center gap-2.5">
      <p v-if="playing" class="flex items-center gap-2 font-medium text-secondary">
        <span class="size-2 rounded-full bg-secondary" aria-hidden="true" />{{ $t("hub.now") }}
      </p>
      <p v-else-if="entry.lastPlayedAt" class="text-muted">
        {{ $t("games.lastPlayed", { date: ago(entry.lastPlayedAt) }) }}
      </p>
      <h2 class="text-3xl leading-none font-semibold sm:text-4xl">
        <NuxtLink :to="link" class="hover:underline">{{ entry.name }}</NuxtLink>
      </h2>
      <p v-if="entry.playtimeMinutes">
        {{ $t("games.playtime", { h: hours(entry.playtimeMinutes) }) }}
      </p>
      <AchievementBar
        v-if="entry.achievements"
        class="max-w-xl"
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
  </section>
</template>
