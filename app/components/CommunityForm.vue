<script setup lang="ts">
import type { CommunityCard, GameCard } from "#shared/types/api";
import { COMMUNITY_LIMITS } from "#shared/utils/community";
/** Création, ou modification si `community` est donnée */
const open = defineModel<boolean>("open", { required: true });
const props = defineProps<{ community?: CommunityCard }>();
const emit = defineEmits<{ saved: [] }>();
const { t } = useI18n();
const { busy, run } = useAction();
const { load: loadMine } = useCommunities();

const name = ref("");
const description = ref("");
const visibility = ref<CommunityCard["visibility"]>("private");
const game = ref<GameCard | null>(null);
const choices = (["private", "public"] as const).map((value) => ({
  value,
  label: t(`community.${value}`),
  description: t(`community.${value}Help`),
}));
const valid = computed(
  () => name.value.trim().length >= 3 && (visibility.value === "private" || game.value !== null),
);

watch(
  open,
  (value) => {
    if (!value) return;
    name.value = props.community?.name ?? "";
    description.value = props.community?.description ?? "";
    visibility.value = props.community?.visibility ?? "private";
    game.value = props.community?.game ?? null;
  },
  { immediate: true },
);

async function submit() {
  if (!valid.value) return;
  const body = {
    name: name.value,
    description: description.value,
    visibility: visibility.value,
    gameId: game.value?.id ?? null,
  };
  const current = props.community;
  await run(
    async () => {
      if (current) {
        await $fetch(`/api/communities/${current.slug}`, { method: "PUT", body });
        emit("saved");
      } else {
        const { slug } = await $fetch<{ slug: string }>("/api/communities", {
          method: "POST",
          body,
        });
        await Promise.all([loadMine(), navigateTo(`/communities/${slug}`)]);
      }
      open.value = false;
    },
    current ? t("common.saved") : t("community.created"),
  );
}
</script>

<template>
  <UModal v-model:open="open" :title="$t(community ? 'community.edit' : 'community.new')">
    <template #body>
      <form id="community-form" class="grid gap-5" @submit.prevent="submit">
        <UFormField :label="$t('community.name')" required>
          <UInput
            v-model="name"
            class="w-full"
            size="lg"
            minlength="3"
            :maxlength="COMMUNITY_LIMITS.name"
            required
          />
        </UFormField>
        <UFormField :label="$t('community.description')" :hint="$t('common.optional')">
          <UTextarea
            v-model="description"
            class="w-full"
            :maxlength="COMMUNITY_LIMITS.description"
            :rows="3"
          />
        </UFormField>
        <URadioGroup
          v-model="visibility"
          :legend="$t('community.visibility')"
          :items="choices"
          variant="card"
        />
        <UFormField
          :label="$t('community.game')"
          :hint="visibility === 'private' ? $t('common.optional') : undefined"
          :help="visibility === 'public' ? $t('community.gameRequired') : undefined"
        >
          <GamePicker v-model="game" />
        </UFormField>
      </form>
    </template>
    <template #footer>
      <UButton
        class="ml-auto"
        type="submit"
        form="community-form"
        :label="$t(community ? 'common.save' : 'community.create')"
        :loading="busy"
        :disabled="!valid"
      />
    </template>
  </UModal>
</template>
