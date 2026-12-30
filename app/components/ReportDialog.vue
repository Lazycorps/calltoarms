<script setup lang="ts">
import { REPORT_REASONS, type ReportSubject } from "#shared/utils/validation";
/** `name` : le joueur, l'auteur du message ou la communauté */
const props = defineProps<{ subject: ReportSubject; name: string }>();
const emit = defineEmits<{ close: [] }>();
const { t } = useI18n();
const { busy, run } = useAction();
const reason = ref<(typeof REPORT_REASONS)[number]>("harassment");
const details = ref("");
const reasons = REPORT_REASONS.map((value) => ({ value, label: t(`report.reasons.${value}`) }));
async function submit() {
  const sent = await run(
    () =>
      $fetch("/api/reports", {
        method: "POST",
        body: { subject: props.subject, reason: reason.value, details: details.value },
      }),
    t("report.sent"),
  );
  if (sent) emit("close");
}
</script>

<template>
  <UModal
    :title="$t(subject.kind === 'message' ? 'report.titleMessage' : 'report.title', { name })"
  >
    <template #body>
      <form id="report-form" class="grid gap-4" @submit.prevent="submit">
        <p v-if="subject.kind !== 'user'" class="text-muted">{{ $t("report.copy") }}</p>
        <UFormField :label="$t('report.reason')">
          <USelect v-model="reason" :items="reasons" class="w-full" />
        </UFormField>
        <UFormField :label="$t('report.details')" :hint="$t('common.optional')">
          <UTextarea v-model="details" class="w-full" maxlength="1000" :rows="4" />
        </UFormField>
      </form>
    </template>
    <template #footer>
      <UButton type="submit" form="report-form" :label="$t('report.submit')" :loading="busy" />
    </template>
  </UModal>
</template>
