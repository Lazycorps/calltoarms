<script setup lang="ts">
import type { CommunityDTO } from "#shared/types/api";
import { canModerate } from "#shared/utils/community";
const props = defineProps<{ community: CommunityDTO }>();
const emit = defineEmits<{ changed: [] }>();
const { t } = useI18n();
const live = useLiveStore();
const copy = useCopy();
const { busy, run } = useAction();
const open = defineModel<boolean>("open", { required: true });
const chosen = ref<string[]>([]);
const inside = computed(() => props.community.membership?.people.map((person) => person.id) ?? []);
const allInside = computed(() => live.friends.every((friend) => inside.value.includes(friend.id)));
watch(open, () => (chosen.value = []));

const renew = () =>
  run(async () => {
    await $fetch(`/api/communities/${props.community.slug}/invite`, { method: "POST" });
    emit("changed");
  }, t("community.renewed"));
const send = () =>
  run(async () => {
    await $fetch(`/api/communities/${props.community.slug}/invitations`, {
      method: "POST",
      body: { friendIds: chosen.value },
    });
    open.value = false;
  }, t("community.sent"));
</script>

<template>
  <UModal v-model:open="open" :title="$t('community.invitePlayers')">
    <template #body>
      <div v-if="community.membership" class="grid gap-6">
        <div class="grid gap-3">
          <p class="text-muted">{{ $t("community.inviteHelp") }}</p>
          <div class="flex flex-wrap gap-2">
            <UButton
              icon="i-lucide-link"
              :label="$t('common.copy')"
              @click="copy(`/i/${community.membership.inviteToken}`)"
            />
            <UButton
              v-if="community.role && canModerate(community.role)"
              color="neutral"
              variant="ghost"
              :label="$t('community.renew')"
              :disabled="busy"
              @click="renew"
            />
          </div>
        </div>
        <div v-if="live.friends.length" class="grid gap-3">
          <h3 class="text-xl font-semibold">{{ $t("community.inviteFriends") }}</h3>
          <p v-if="allInside" class="text-muted">{{ $t("community.allFriendsIn") }}</p>
          <FriendPicker v-else v-model="chosen" :hidden="inside" />
        </div>
      </div>
    </template>
    <template v-if="live.friends.length && !allInside" #footer>
      <UButton
        class="ml-auto"
        :label="$t('community.send')"
        :loading="busy"
        :disabled="!chosen.length"
        @click="send"
      />
    </template>
  </UModal>
</template>
