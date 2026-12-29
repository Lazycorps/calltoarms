<script setup lang="ts">
defineProps<{ message: string }>();
const emit = defineEmits<{ close: [confirmed: boolean] }>();
</script>

<template>
  <UModal :title="message" :close="false" :dismissible="false">
    <template #footer>
      <UButton
        color="neutral"
        variant="ghost"
        :label="$t('common.back')"
        @click="emit('close', false)"
      />
      <UButton
        class="ml-auto"
        color="error"
        :label="$t('common.confirm')"
        @click="emit('close', true)"
      />
    </template>
  </UModal>
</template>
