<script setup lang="ts">
import type { PlatformAccountDTO } from "#shared/types/api";
/** `keep` : garder les données affichées ; `erase` : tout effacer ; null : ne rien faire */
defineProps<{ account: PlatformAccountDTO; name: string }>();
const emit = defineEmits<{ close: [choice: "keep" | "erase" | null] }>();
const choice = ref<"keep" | "erase">("keep");
</script>

<template>
  <UModal
    :title="$t('settings.unlinkTitle', { name })"
    :description="
      $t('settings.unlinkCounts', { games: account.games, achievements: account.achievements })
    "
    :close="false"
    :dismissible="false"
  >
    <template #body>
      <URadioGroup
        v-model="choice"
        :items="[
          {
            value: 'keep',
            label: $t('settings.unlinkKeep'),
            description: $t('settings.unlinkKeepHelp'),
          },
          {
            value: 'erase',
            label: $t('settings.unlinkErase'),
            description: $t('settings.unlinkEraseHelp', { name }),
          },
        ]"
      />
    </template>
    <template #footer>
      <UButton
        color="neutral"
        variant="ghost"
        :label="$t('common.back')"
        @click="emit('close', null)"
      />
      <UButton
        class="ml-auto"
        :color="choice === 'erase' ? 'error' : 'primary'"
        :label="$t(choice === 'erase' ? 'settings.unlinkErase' : 'settings.unlink')"
        @click="emit('close', choice)"
      />
    </template>
  </UModal>
</template>
