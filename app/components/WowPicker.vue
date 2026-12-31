<script setup lang="ts">
import { MAX_WOW_SHOWN, type WowCharacterDTO } from "#shared/types/api";
/** Choix des personnages montrés sur le profil, enregistré à la fermeture de la liste */
const props = defineProps<{ characters: WowCharacterDTO[] }>();
const emit = defineEmits<{ changed: [] }>();
const { t } = useI18n();
const { busy, run } = useAction();
const idOf = ({ game, region, characterId }: WowCharacterDTO) => `${game}:${region}:${characterId}`;
const saved = computed(() => props.characters.filter((item) => item.shown).map(idOf));
const picked = ref<string[]>([]);
watch(saved, (ids) => (picked.value = ids), { immediate: true });
const items = computed(() =>
  props.characters.map((character) => ({
    value: idOf(character),
    label: t(character.game === "forever" ? "wow.choiceForever" : "wow.choice", {
      name: character.name,
      realm: character.realm,
      level: character.level,
    }),
    disabled: picked.value.length >= MAX_WOW_SHOWN && !picked.value.includes(idOf(character)),
  })),
);
async function save(open: boolean) {
  if (open || [...picked.value].sort().join() === [...saved.value].sort().join()) return;
  const done = await run(async () => {
    const characters = props.characters
      .filter((item) => picked.value.includes(idOf(item)))
      .map(({ game, region, characterId }) => ({ game, region, characterId }));
    await $fetch("/api/platforms/battlenet/characters", { method: "PUT", body: { characters } });
    emit("changed");
  });
  if (!done) picked.value = saved.value;
}
</script>

<template>
  <UFormField :label="$t('wow.shown')" :help="$t('wow.shownHelp', { n: MAX_WOW_SHOWN })">
    <USelectMenu
      v-model="picked"
      class="w-full"
      multiple
      value-key="value"
      :items="items"
      :disabled="busy"
      @update:open="save"
    />
  </UFormField>
</template>
