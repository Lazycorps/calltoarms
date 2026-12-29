<script setup lang="ts">
import type { PsnAccountDTO, PsnTrialDTO } from "#shared/types/api";
/** Compte PSN de Calltoarms, réservé aux administrateurs */
const { t, locale } = useI18n();
const { busy, run } = useAction();
const { data: account, refresh } = await useFetch<PsnAccountDTO>("/api/admin/psn");
const npsso = ref("");
const onlineId = ref("");
const trial = ref<PsnTrialDTO | null>(null);
const working = computed(() => ["ok", "expiring"].includes(account.value?.status ?? ""));
const color = computed(() =>
  working.value ? (account.value?.status === "ok" ? "success" : "warning") : "neutral",
);
const until = computed(() =>
  account.value?.expiresAt
    ? new Date(account.value.expiresAt).toLocaleDateString(locale.value, { dateStyle: "long" })
    : "",
);
const save = () =>
  run(async () => {
    await $fetch("/api/admin/psn", { method: "PUT", body: { npsso: npsso.value } });
    npsso.value = "";
    await refresh();
  }, t("common.saved"));
const setEnabled = (enabled: boolean) =>
  run(async () => {
    await $fetch("/api/admin/psn", { method: "PATCH", body: { enabled } });
    await refresh();
  });
const test = () =>
  run(async () => {
    trial.value = null;
    trial.value = await $fetch<PsnTrialDTO>("/api/admin/psn/trial", {
      method: "POST",
      body: { onlineId: onlineId.value },
    });
  });
</script>

<template>
  <section v-if="account" class="grid max-w-2xl gap-4">
    <SectionHead :title="$t('admin.psn.title')" />
    <p>{{ $t("admin.psn.intro") }}</p>
    <div class="flex flex-wrap items-center gap-3">
      <UBadge :color="color" variant="subtle" :label="$t(`admin.psn.status.${account.status}`)" />
      <span v-if="account.displayName" class="font-semibold">{{ account.displayName }}</span>
      <span v-if="working" class="text-muted">{{ $t("admin.psn.until", { date: until }) }}</span>
      <UButton
        v-if="working"
        size="sm"
        color="error"
        variant="ghost"
        :label="$t('admin.psn.stop')"
        :disabled="busy"
        @click="setEnabled(false)"
      />
      <UButton
        v-if="account.status === 'stopped'"
        size="sm"
        :label="$t('admin.psn.start')"
        :disabled="busy"
        @click="setEnabled(true)"
      />
    </div>
    <p v-if="account.status === 'unconfigured'">{{ $t("admin.psn.keyMissing") }}</p>
    <form v-else class="grid gap-3" @submit.prevent="save">
      <i18n-t keypath="admin.psn.help" tag="p" class="text-muted">
        <template #link>
          <a
            href="https://ca.account.sony.com/api/v1/ssocookie"
            target="_blank"
            rel="noreferrer noopener"
            class="underline"
            >ca.account.sony.com</a
          >
        </template>
      </i18n-t>
      <UFormField :label="$t('admin.psn.token')">
        <UInput v-model="npsso" type="password" class="w-full" autocomplete="off" required />
      </UFormField>
      <UButton
        type="submit"
        class="justify-self-start"
        :label="$t('common.save')"
        :loading="busy"
        :disabled="!npsso"
      />
    </form>
    <form v-if="working" class="flex flex-wrap items-end gap-2" @submit.prevent="test">
      <UFormField :label="$t('admin.psn.trialId')" class="min-w-0 grow">
        <UInput
          v-model="onlineId"
          class="w-full"
          required
          minlength="3"
          maxlength="16"
          autocomplete="off"
        />
      </UFormField>
      <UButton type="submit" variant="subtle" :label="$t('admin.psn.trial')" :loading="busy" />
    </form>
    <ul v-if="trial" class="grid gap-1" aria-live="polite">
      <li>{{ $t(`admin.psn.about.${trial.about}`) }}</li>
      <li>
        {{ trial.library ? $t("admin.psn.library", trial.library) : $t("admin.psn.private") }}
      </li>
    </ul>
  </section>
</template>
