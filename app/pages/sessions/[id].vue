<script setup lang="ts">
import type { SessionDTO, Vote } from "#shared/types/api";
const route = useRoute();
const { t } = useI18n();
const live = useLiveStore();
const confirm = useConfirm();
const { busy, run } = useAction();
const { day, time } = useFormat();
const id = computed(() => String(route.params.id));
const {
  data: item,
  error,
  refresh,
} = await useFetch<SessionDTO>(() => `/api/sessions/${id.value}`);
if (error.value) throw createError({ statusCode: 404, fatal: true });
useLiveRefresh(["session"], refresh, () => id.value);
const VOTES: Vote[] = ["yes", "maybe", "no"];
const now = useClock(30_000);
const isPast = (iso: string) => new Date(iso).getTime() <= now.value;
const act = (path: string, body: object = {}, method: "POST" | "PUT" = "POST") =>
  run(async () => {
    await $fetch(`/api/sessions/${id.value}/${path}`, { method, body });
    await Promise.all([refresh(), live.loadSessions()]);
  });
const cancel = async () => {
  if (await confirm(t("sessions.cancelConfirm"))) await act("cancel");
};
useHead({ title: () => `${item.value?.title ?? ""} - Calltoarms` });
</script>

<template>
  <article v-if="item" class="grid items-start gap-8 pb-8 sm:grid-cols-[14rem_1fr]">
    <NuxtLink :to="`/g/${item.game.slug}`" class="w-32 sm:w-full" :aria-label="item.game.name">
      <GameCover :name="item.game.name" :cover-url="item.game.coverUrl" />
    </NuxtLink>
    <div class="grid max-w-2xl gap-6">
      <div>
        <p class="text-muted">
          {{
            $t(item.community ? "sessions.byInGroup" : "sessions.by", {
              name: item.host.displayName,
              community: item.community?.name,
            })
          }}
        </p>
        <h1 class="text-5xl leading-none font-semibold">{{ item.title }}</h1>
        <p v-if="item.startsAt" class="mt-3 text-xl font-medium">
          {{ day(item.startsAt) }}, {{ time(item.startsAt) }}
        </p>
        <UBadge
          v-if="item.status !== 'confirmed'"
          class="mt-3"
          size="lg"
          variant="subtle"
          :color="item.status === 'cancelled' ? 'error' : 'primary'"
          :label="$t(`sessions.${item.status}`)"
        />
      </div>
      <p v-if="item.description" class="break-words whitespace-pre-line">{{ item.description }}</p>

      <section v-if="item.status === 'polling'">
        <h2 class="mb-2 text-2xl font-semibold">{{ $t("sessions.votes") }}</h2>
        <ul class="grid gap-2">
          <li
            v-for="slot in item.slots"
            :key="slot.id"
            class="flex flex-wrap items-center gap-3 rounded-lg bg-muted p-3"
          >
            <div class="min-w-40 grow">
              <p class="font-semibold">{{ day(slot.startsAt) }}, {{ time(slot.startsAt) }}</p>
              <p class="text-sm text-muted">
                {{
                  VOTES.map((vote) => `${$t(`sessions.vote.${vote}`)} ${slot.votes[vote]}`).join(
                    ", ",
                  )
                }}
              </p>
            </div>
            <UFieldGroup>
              <UButton
                v-for="vote in VOTES"
                :key="vote"
                size="sm"
                :color="slot.myVote === vote ? 'secondary' : 'neutral'"
                :variant="slot.myVote === vote ? 'solid' : 'subtle'"
                :aria-pressed="slot.myVote === vote"
                :label="$t(`sessions.vote.${vote}`)"
                :disabled="busy || isPast(slot.startsAt)"
                @click="act('votes', { votes: [{ slotId: slot.id, vote }] }, 'PUT')"
              />
            </UFieldGroup>
            <UButton
              v-if="item.isHost"
              size="sm"
              :label="$t('sessions.choose')"
              :disabled="busy || isPast(slot.startsAt)"
              @click="act('confirm', { slotId: slot.id })"
            />
          </li>
        </ul>
      </section>

      <div v-if="item.status !== 'cancelled'" class="flex flex-wrap gap-2">
        <template v-if="!item.isHost && item.status === 'confirmed'">
          <UButton
            :label="$t('sessions.going')"
            :variant="item.myStatus === 'going' || item.myStatus === 'invited' ? 'solid' : 'subtle'"
            :color="item.myStatus === 'going' ? 'secondary' : 'primary'"
            :aria-pressed="item.myStatus === 'going'"
            :disabled="busy"
            @click="act('answer', { status: 'going' })"
          />
          <UButton
            :label="$t('sessions.decline')"
            color="neutral"
            :variant="item.myStatus === 'declined' ? 'solid' : 'subtle'"
            :aria-pressed="item.myStatus === 'declined'"
            :disabled="busy"
            @click="act('answer', { status: 'declined' })"
          />
        </template>
        <UButton
          v-if="item.status === 'confirmed'"
          external
          :to="`/api/sessions/${item.id}/calendar`"
          color="neutral"
          variant="subtle"
          icon="i-lucide-calendar-plus"
          :label="$t('sessions.calendar')"
        />
        <UButton
          v-if="item.isHost"
          color="error"
          variant="ghost"
          :label="$t('sessions.cancel')"
          :disabled="busy"
          @click="cancel"
        />
      </div>

      <section>
        <h2 class="text-2xl font-semibold">{{ $t("sessions.people") }}</h2>
        <ul class="divide-y divide-default">
          <PlayerRow
            v-for="player in item.participants"
            :key="player.id"
            :player="player"
            :detail="$t(`sessions.peopleStatus.${player.status}`)"
          />
        </ul>
      </section>
    </div>
  </article>
</template>
