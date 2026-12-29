<script setup lang="ts">
import type { PsnLinkDTO } from "#shared/types/api";
defineProps<{ pending: PsnLinkDTO | null }>();
const emit = defineEmits<{ changed: [] }>();
const { t } = useI18n();
const { busy, run } = useAction();
const onlineId = ref("");
const send = (path: string, method: "POST" | "DELETE", success?: string, body?: object) =>
  run(async () => {
    await $fetch<unknown>(`/api/platforms/playstation/link${path}`, { method, body });
    emit("changed");
  }, success);
const start = () => send("", "POST", undefined, { onlineId: onlineId.value });
const verify = () =>
  send("/verify", "POST", t("settings.linkResults.linked", { name: "PlayStation" }));
</script>

<template>
  <div v-if="pending" class="grid gap-3">
    <div class="flex items-center gap-3">
      <UAvatar :src="pending.avatarUrl ?? undefined" :alt="pending.displayName" />
      <span class="truncate font-semibold">{{ pending.displayName }}</span>
    </div>
    <p>{{ $t("settings.psnCodeHelp") }}</p>
    <p class="font-mono text-2xl font-semibold select-all">{{ pending.code }}</p>
    <p class="text-muted">{{ $t("settings.psnCodeAfter") }}</p>
    <div class="flex flex-wrap gap-2">
      <UButton :label="$t('settings.psnVerify')" :loading="busy" @click="verify" />
      <UButton
        color="neutral"
        variant="ghost"
        :label="$t('settings.psnOther')"
        :disabled="busy"
        @click="send('', 'DELETE')"
      />
    </div>
  </div>
  <form v-else class="flex flex-wrap items-end gap-2" @submit.prevent="start">
    <UFormField :label="$t('settings.psnId')" class="min-w-0 grow">
      <UInput
        v-model="onlineId"
        class="w-full"
        required
        minlength="3"
        maxlength="16"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
      />
    </UFormField>
    <UButton
      type="submit"
      icon="i-simple-icons-playstation"
      :label="$t('settings.link', { name: 'PlayStation' })"
      :loading="busy"
    />
  </form>
</template>
