<script setup lang="ts">
import type { CommunityDTO } from "#shared/types/api";
const props = defineProps<{ community: CommunityDTO }>();
const live = useLiveStore();
const { start } = useCompose();
const planning = ref(false);
const isHere = (item: { community: { slug: string } | null }) =>
  item.community?.slug === props.community.slug;
const calls = computed(() => live.calls.filter(isHere));
const sessions = computed(() => live.sessions.filter(isHere));
</script>

<template>
  <div class="grid gap-10">
    <section>
      <SectionHead :title="$t('community.calls')" />
      <div class="grid justify-items-start gap-3">
        <CallCard v-for="call in calls" :key="call.id" class="w-full" :call="call" />
        <p v-if="live.ready && !calls.length" class="text-muted">{{ $t("community.noCalls") }}</p>
        <UButton
          icon="i-lucide-chevrons-up"
          :label="$t('community.callGroup')"
          @click="start({ community: community.slug, game: community.game ?? undefined })"
        />
      </div>
    </section>
    <section>
      <SectionHead :title="$t('community.sessions')">
        <UButton variant="link" :label="$t('sessions.new')" @click="planning = true" />
      </SectionHead>
      <div v-if="sessions.length" class="grid gap-2">
        <SessionCard v-for="item in sessions" :key="item.id" :session="item" />
      </div>
      <p v-else-if="live.ready" class="text-muted">{{ $t("community.noSessions") }}</p>
    </section>
    <SessionForm
      v-model:open="planning"
      :initial-game="community.game"
      :initial-community="community.slug"
    />
  </div>
</template>
