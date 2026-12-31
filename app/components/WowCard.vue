<script setup lang="ts">
import type { WowCharacterDTO } from "#shared/types/api";
/** Personnages de World of Warcraft que le joueur montre */
defineProps<{ characters: WowCharacterDTO[] }>();
const { t } = useI18n();
const { number, ago } = useFormat();
const identity = ({ level, race, className, spec }: WowCharacterDTO) =>
  [t("wow.level", { n: level }), race, className, spec].filter(Boolean).join(", ");
const place = ({ game, realm, region, guild }: WowCharacterDTO) =>
  [
    [game === "forever" ? "Forever" : "", realm, `(${region.toUpperCase()})`]
      .filter(Boolean)
      .join(" "),
    guild && t("wow.guild", { name: guild }),
  ]
    .filter(Boolean)
    .join(", ");
const figures = (character: WowCharacterDTO) =>
  [
    { label: t("wow.itemLevel"), value: character.itemLevel },
    { label: t("wow.mythicRating"), value: character.mythicRating },
    { label: t("wow.achievementPoints"), value: character.achievementPoints },
  ].flatMap(({ label, value }) => (value ? [{ label, value: number(Math.round(value)) }] : []));
</script>

<template>
  <section class="grid gap-5 rounded-lg bg-muted p-5 lg:p-6">
    <h2 class="text-2xl font-semibold">{{ $t("wow.title") }}</h2>
    <ul class="grid gap-x-12 gap-y-8" :class="{ 'lg:grid-cols-2': characters.length > 1 }">
      <li
        v-for="character in characters"
        :key="`${character.game}:${character.region}:${character.characterId}`"
        class="grid min-w-0 content-start gap-4"
      >
        <div class="flex min-w-0 items-center gap-4">
          <UAvatar
            :src="character.avatarUrl ?? undefined"
            :alt="character.name"
            size="3xl"
            class="rounded-md"
          />
          <div class="min-w-0">
            <h3 class="truncate text-xl font-semibold">{{ character.name }}</h3>
            <p>{{ identity(character) }}</p>
            <p class="text-muted">{{ place(character) }}</p>
            <p v-if="character.lastLoginAt" class="text-muted">
              {{ $t("wow.lastLogin", { date: ago(character.lastLoginAt) }) }}
            </p>
            <NuxtLink
              :to="character.armoryUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="inline-flex items-center gap-1.5 underline"
              :aria-label="$t('wow.armoryOf', { name: character.name })"
            >
              {{ $t("wow.armory") }}
              <UIcon name="i-lucide-external-link" class="size-4" />
            </NuxtLink>
          </div>
        </div>
        <dl v-if="figures(character).length" class="flex flex-wrap gap-x-8 gap-y-3">
          <div
            v-for="figure in figures(character)"
            :key="figure.label"
            class="flex flex-col-reverse"
          >
            <dt class="text-sm text-muted">{{ figure.label }}</dt>
            <dd class="font-display text-2xl leading-tight font-semibold tabular-nums">
              {{ figure.value }}
            </dd>
          </div>
        </dl>
      </li>
    </ul>
  </section>
</template>
