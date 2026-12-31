<script setup lang="ts">
import { COMMUNITY_NOTIFY, type CommunityDTO, type CommunityNotify } from "#shared/types/api";
import { canModerate } from "#shared/utils/community";
const open = defineModel<boolean>("open", { required: true });
const props = defineProps<{ community: CommunityDTO; busy: boolean }>();
const emit = defineEmits<{ changed: []; leave: []; destroy: []; report: [] }>();
const { t } = useI18n();
const store = useMeStore();
const { busy: saving, run } = useAction();
const editing = ref(false);
const levels = COMMUNITY_NOTIFY.map((value) => ({
  value,
  label: t(`community.notifyLevel.${value}`),
}));
const save = (changes: { showPresence?: boolean; notify?: CommunityNotify }) =>
  run(async () => {
    await $fetch(`/api/communities/${props.community.slug}/membership`, {
      method: "PATCH",
      body: changes,
    });
    emit("changed");
  });
</script>

<template>
  <USlideover v-model:open="open" :title="community.name" :description="$t('community.settings')">
    <template #body>
      <div v-if="community.membership" class="grid gap-8">
        <div class="grid gap-2">
          <CommunityFacts :community="community" />
          <p v-if="community.description" class="break-words whitespace-pre-line">
            {{ community.description }}
          </p>
          <UButton
            v-if="community.role === 'owner'"
            class="justify-self-start"
            color="neutral"
            variant="subtle"
            icon="i-lucide-pencil"
            :label="$t('community.edit')"
            @click="editing = true"
          />
        </div>
        <USwitch
          :model-value="community.membership.showPresence"
          :label="$t('community.showPresence')"
          :description="
            $t(
              store.me?.presenceVisibility === 'nobody'
                ? 'community.presenceOff'
                : 'community.showPresenceHelp',
            )
          "
          :disabled="saving"
          @update:model-value="(value) => save({ showPresence: value })"
        />
        <UFormField :label="$t('community.notify')" :help="$t('community.notifyHelp')">
          <USelect
            class="w-full"
            :model-value="community.membership.notify"
            :items="levels"
            :disabled="saving"
            @update:model-value="(value) => save({ notify: value })"
          />
        </UFormField>
        <CommunityBans
          v-if="community.role && canModerate(community.role)"
          :slug="community.slug"
          :community-id="community.id"
        />
        <div class="flex flex-wrap gap-2">
          <UButton
            v-if="community.role === 'owner'"
            color="error"
            variant="ghost"
            icon="i-lucide-trash-2"
            :label="$t('community.delete')"
            :disabled="busy"
            @click="emit('destroy')"
          />
          <template v-else>
            <UButton
              color="neutral"
              variant="ghost"
              icon="i-lucide-log-out"
              :label="$t('community.leave')"
              :disabled="busy"
              @click="emit('leave')"
            />
            <UButton
              color="neutral"
              variant="ghost"
              icon="i-lucide-flag"
              :label="$t('community.report')"
              @click="emit('report')"
            />
          </template>
        </div>
        <CommunityForm v-model:open="editing" :community="community" @saved="emit('changed')" />
      </div>
    </template>
  </USlideover>
</template>
