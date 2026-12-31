<script setup lang="ts">
import type { GameCard, GameChoice, GameSuggestions } from "#shared/types/api";

/** Choix d'un jeu dans tout le catalogue. La possession est indiquée, jamais exigée. */
const model = defineModel<GameCard | null>({ required: true });
const props = defineProps<{
  /** Jaquettes en grille plutôt qu'une liste */
  covers?: boolean;
  /** Amis avec qui jouer : leurs jeux en commun remplacent les suggestions */
  withFriends?: string[];
}>();
const { t } = useI18n();
const errorText = useErrorText();
const input = ref("");
const suggestions = ref<GameSuggestions | null>(null);
const results = ref<GameChoice[] | null>(null);
const common = ref<GameCard[] | null>(null);
const commonError = ref("");
const searching = ref(false);
const highlighted = ref(-1);
const listId = useId();
let request = 0;

const trimmed = computed(() => input.value.trim());
const groups = computed((): { label: string; games: (GameCard & Partial<GameChoice>)[] }[] => {
  if (trimmed.value.length >= 2) {
    return [{ label: t("picker.results"), games: results.value ?? [] }].filter(
      (group) => group.games.length,
    );
  }
  if (props.withFriends?.length) {
    return common.value?.length ? [{ label: t("picker.common"), games: common.value }] : [];
  }
  const source = suggestions.value;
  if (!source) return [];
  // Un même jeu n'est proposé qu'une fois
  const seen = new Set<number>();
  // En grille, une rangée de deux ou trois jeux récents serait presque vide
  const own = props.covers
    ? [{ label: t("picker.mine"), games: [...source.recent, ...source.library] }]
    : [
        { label: t("picker.recent"), games: source.recent },
        { label: t("picker.library"), games: source.library },
      ];
  return [...own, { label: t("picker.trending"), games: source.trending }]
    .map((group) => ({
      ...group,
      games: group.games.filter((game) => !seen.has(game.id) && seen.add(game.id)),
    }))
    .filter((group) => group.games.length);
});
const flat = computed(() => groups.value.flatMap((group) => group.games));

const search = useDebounceFn(async (text: string) => {
  const current = ++request;
  try {
    const found = await $fetch<GameChoice[]>("/api/games/search", { query: { q: text } });
    // Une réponse plus lente ne remplace pas une recherche plus récente
    if (current === request) results.value = found;
  } catch {
    if (current === request) results.value = [];
  } finally {
    if (current === request) searching.value = false;
  }
}, 250);

watch(trimmed, (text) => {
  highlighted.value = -1;
  if (text.length < 2) {
    request++;
    results.value = null;
    searching.value = false;
    return;
  }
  searching.value = true;
  void search(text);
});

watch(
  () => props.withFriends?.join(",") ?? "",
  async (ids) => {
    highlighted.value = -1;
    common.value = null;
    commonError.value = "";
    if (!ids) return;
    const isCurrent = () => ids === props.withFriends?.join(",");
    try {
      const found = await $fetch<GameCard[]>("/api/games/common", { query: { with: ids } });
      if (isCurrent()) common.value = found;
    } catch (error) {
      if (isCurrent()) commonError.value = errorText(error);
    }
  },
  { immediate: true },
);

onMounted(async () => {
  suggestions.value = await $fetch<GameSuggestions>("/api/games/suggestions").catch(() => null);
});

function choose(game: GameCard) {
  model.value = game;
  input.value = "";
}
function move(step: number) {
  if (!flat.value.length) return;
  highlighted.value = (highlighted.value + step + flat.value.length) % flat.value.length;
  void nextTick(() =>
    document
      .getElementById(`${listId}-${flat.value[highlighted.value]?.id}`)
      ?.scrollIntoView({ block: "nearest" }),
  );
}
function enter() {
  const game = flat.value[highlighted.value] ?? (results.value ? flat.value[0] : undefined);
  if (game) choose(game);
}
function hint(game: Partial<GameChoice>): string {
  return [
    game.releaseYear,
    game.owned ? t("picker.owned") : null,
    game.friendsOwning
      ? t("picker.friendsOwning", { n: game.friendsOwning }, game.friendsOwning)
      : null,
  ]
    .filter(Boolean)
    .join(" · ");
}
</script>

<template>
  <div
    v-if="model && covers"
    class="flex items-center gap-4 rounded-lg p-3 text-white"
    :style="{ backgroundColor: tintOf(model.name) }"
  >
    <GameCover class="w-16 shrink-0" :name="model.name" :cover-url="model.coverUrl" />
    <span class="min-w-0 grow font-display text-3xl leading-none font-semibold break-words">
      {{ model.name }}
    </span>
    <UButton :class="ON_TINT" :label="$t('picker.change')" @click="model = null" />
  </div>
  <div v-else-if="model" class="flex items-center gap-3 rounded-md bg-elevated p-2">
    <GameCover class="w-11 shrink-0" :name="model.name" :cover-url="model.coverUrl" />
    <span class="min-w-0 grow truncate font-semibold">{{ model.name }}</span>
    <UButton color="neutral" variant="ghost" :label="$t('picker.change')" @click="model = null" />
  </div>
  <div v-else class="grid gap-2">
    <UInput
      v-model="input"
      icon="i-lucide-search"
      size="lg"
      :placeholder="$t('picker.placeholder')"
      :loading="searching"
      role="combobox"
      :aria-label="$t('picker.placeholder')"
      aria-expanded="true"
      :aria-controls="listId"
      :aria-activedescendant="flat[highlighted] ? `${listId}-${flat[highlighted]!.id}` : undefined"
      autocomplete="off"
      @keydown.down.prevent="move(1)"
      @keydown.up.prevent="move(-1)"
      @keydown.enter.prevent="enter"
    />
    <p v-if="!covers" class="text-sm text-muted">{{ $t("picker.hint") }}</p>
    <div
      :id="listId"
      role="listbox"
      class="overflow-y-auto"
      :class="covers ? 'max-h-80' : 'max-h-64'"
      :aria-label="$t('picker.label')"
    >
      <div
        v-for="group in groups"
        :key="group.label"
        role="group"
        :aria-label="group.label"
        :class="{ 'grid grid-cols-3 gap-x-1 sm:grid-cols-5': covers }"
      >
        <p class="col-span-full px-2 pt-2 pb-1 text-sm font-semibold text-muted" aria-hidden="true">
          {{ group.label }}
        </p>
        <div
          v-for="game in group.games"
          :id="`${listId}-${game.id}`"
          :key="game.id"
          role="option"
          :aria-selected="flat[highlighted]?.id === game.id"
          class="cursor-pointer rounded-md p-1.5 hover:bg-elevated"
          :class="[
            covers ? 'min-w-0' : 'flex items-center gap-3',
            { 'bg-elevated': flat[highlighted]?.id === game.id },
          ]"
          :title="covers ? game.name : undefined"
          @click="choose(game)"
        >
          <GameCover
            :class="covers ? '' : 'w-9 shrink-0'"
            :name="game.name"
            :cover-url="game.coverUrl"
          />
          <span class="min-w-0" :class="{ 'mt-1.5 block text-sm': covers }">
            <span class="block truncate font-medium">{{ game.name }}</span>
            <span class="block truncate text-sm text-muted">{{ hint(game) }}</span>
          </span>
        </div>
      </div>
      <p
        v-if="trimmed.length < 2 && withFriends?.length && (commonError || common?.length === 0)"
        class="p-2 text-muted"
      >
        {{ commonError || $t("picker.commonNone") }}
      </p>
      <p
        v-if="trimmed.length >= 2 && results && !results.length && !searching"
        class="p-2 text-muted"
      >
        {{ $t("picker.none", { q: trimmed }) }}
      </p>
    </div>
  </div>
</template>
