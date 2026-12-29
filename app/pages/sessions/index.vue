<script setup lang="ts">
const { t } = useI18n();
const live = useLiveStore();
const planning = ref(false);
useHead({ title: () => `${t("sessions.title")} - Calltoarms` });
</script>

<template>
  <div class="grid gap-6 pb-8">
    <div class="flex flex-wrap items-center justify-between gap-4">
      <h1 class="text-4xl font-semibold">{{ $t("sessions.title") }}</h1>
      <UButton icon="i-lucide-calendar-plus" :label="$t('sessions.new')" @click="planning = true" />
    </div>
    <div v-if="live.sessions.length" class="grid gap-3 md:grid-cols-2">
      <SessionCard v-for="item in live.sessions" :key="item.id" :session="item" />
    </div>
    <p v-else-if="live.ready" class="text-muted">{{ $t("sessions.none") }}</p>
    <SessionForm v-model:open="planning" />
  </div>
</template>
