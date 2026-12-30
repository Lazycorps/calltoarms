<script setup lang="ts">
const model = defineModel<string[]>({ required: true });
const props = defineProps<{ hidden?: string[] }>();
const live = useLiveStore();
const shown = computed(() => live.friends.filter((friend) => !props.hidden?.includes(friend.id)));
const toggle = (id: string) => {
  model.value = model.value.includes(id)
    ? model.value.filter((item) => item !== id)
    : [...model.value, id];
};
</script>

<template>
  <div class="flex flex-wrap gap-2">
    <button
      v-for="friend in shown"
      :key="friend.id"
      type="button"
      :aria-pressed="model.includes(friend.id)"
      class="flex items-center gap-2 rounded-full border py-1 pr-3 pl-1 font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      :class="
        model.includes(friend.id)
          ? 'border-primary bg-primary/15 text-highlighted'
          : 'border-default text-muted hover:text-default'
      "
      @click="toggle(friend.id)"
    >
      <UAvatar :src="friend.avatarUrl ?? undefined" :alt="friend.displayName" size="xs" />
      {{ friend.displayName }}
    </button>
  </div>
</template>
