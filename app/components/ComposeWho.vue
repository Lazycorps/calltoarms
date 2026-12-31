<script setup lang="ts">
/** À qui s'adresser : un groupe, ou des amis un par un */
export type Audience = "all" | "selected" | "owners" | "community";
const props = defineProps<{ mode: "now" | "later"; allowAll: boolean }>();
const audience = defineModel<Audience>("audience", { required: true });
const community = defineModel<string | null>("community", { required: true });
const friendIds = defineModel<string[]>("friendIds", { required: true });
const { t } = useI18n();
const live = useLiveStore();
const { items } = useCommunities();

const groups = computed(() => [
  ...(live.friends.length && props.allowAll
    ? [{ key: "all", audience: "all" as const, icon: "i-lucide-users", label: t("compose.all") }]
    : []),
  // Une session n'invite que des amis choisis ou une communauté
  ...(live.friends.length && props.mode === "now"
    ? [
        {
          key: "owners",
          audience: "owners" as const,
          icon: "i-lucide-library-big",
          label: t("compose.owners"),
        },
      ]
    : []),
]);
function pickGroup(value: Audience, slug: string | null = null) {
  audience.value = value;
  community.value = slug;
  friendIds.value = [];
}
/** Choisir un ami remplace le groupe choisi */
function pickFriends(ids: string[]) {
  audience.value = "selected";
  community.value = null;
  friendIds.value = ids;
}
</script>

<template>
  <div class="grid grid-cols-1 gap-2">
    <div v-if="groups.length || items.length" class="flex flex-wrap gap-2">
      <ChoiceChip
        v-for="group in groups"
        :key="group.key"
        class="rounded-full px-3 py-1.5"
        :active="audience === group.audience"
        @click="pickGroup(group.audience)"
      >
        <UIcon :name="group.icon" class="size-4" />{{ group.label }}
      </ChoiceChip>
      <ChoiceChip
        v-for="item in items"
        :key="item.value"
        class="max-w-full rounded-full py-1 pr-3 pl-1"
        :active="audience === 'community' && community === item.value"
        @click="pickGroup('community', item.value)"
      >
        <span
          class="grid size-6 shrink-0 place-items-center rounded-full font-display text-xs font-semibold text-white"
          :style="{ backgroundColor: tintOf(item.value) }"
          aria-hidden="true"
          >{{ initialsOf(item.label) }}</span
        >
        <span class="truncate">{{ item.label }}</span>
      </ChoiceChip>
    </div>
    <FriendPicker
      v-if="live.friends.length"
      class="max-h-32 -m-0.5 overflow-y-auto p-0.5"
      :model-value="audience === 'selected' ? friendIds : []"
      @update:model-value="pickFriends"
    />
    <p v-if="audience === 'owners'" class="text-sm text-muted">{{ $t("compose.ownersHint") }}</p>
    <p v-if="!live.friends.length && audience !== 'community'" class="text-muted">
      {{ $t(mode === "now" ? "compose.noFriendsNow" : "compose.noFriendsLater") }}
    </p>
  </div>
</template>
