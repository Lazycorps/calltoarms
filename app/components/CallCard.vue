<script setup lang="ts">
import type { CallDTO } from "#shared/types/api";
const props = defineProps<{ call: CallDTO }>();
const { busy, answer, full } = useCallAnswer(() => props.call);
const copy = useCopy();
</script>

<template>
  <article
    class="grid grid-cols-[4.5rem_1fr] gap-4 rounded-lg bg-muted p-4 sm:grid-cols-[6rem_1fr]"
  >
    <NuxtLink :to="`/calls/${call.id}`" tabindex="-1" aria-hidden="true">
      <GameCover :name="call.game.name" :cover-url="call.game.coverUrl" />
    </NuxtLink>
    <div class="grid min-w-0 content-start gap-3">
      <div>
        <h3 class="text-2xl leading-tight font-semibold">
          <NuxtLink :to="`/calls/${call.id}`" class="hover:underline">{{
            call.game.name
          }}</NuxtLink>
        </h3>
        <p class="text-muted">
          <CallOrigin :call="call" />
        </p>
      </div>
      <p v-if="call.message" class="break-words">{{ call.message }}</p>
      <CallSeats :call="call" />
      <CallFuse :created-at="call.createdAt" :expires-at="call.expiresAt" />
      <UButton
        v-if="call.isHost"
        class="justify-self-start"
        variant="subtle"
        icon="i-lucide-link"
        :label="$t('call.share')"
        @click="copy(`/c/${call.shareToken}`)"
      />
      <CallAnswer v-else :current="call.myResponse" :full="full" :busy="busy" @answer="answer" />
    </div>
  </article>
</template>
