<script setup lang="ts">
import type { DropdownMenuItem } from "@nuxt/ui";
import type { CommunityDTO, CommunityPerson, CommunityRole } from "#shared/types/api";
import { canRemove } from "#shared/utils/community";
const props = defineProps<{ community: CommunityDTO }>();
const emit = defineEmits<{ changed: [] }>();
const { t } = useI18n();
const store = useMeStore();
const confirm = useConfirm();
const { run } = useAction();

const base = computed(() => `/api/communities/${props.community.slug}`);
const act = (request: () => Promise<unknown>) =>
  run(async () => {
    await request();
    emit("changed");
  });
const setRole = (person: CommunityPerson, role: CommunityRole) =>
  act(() => $fetch(`${base.value}/members/${person.id}`, { method: "PATCH", body: { role } }));

function actions(person: CommunityPerson): DropdownMenuItem[][] {
  const mine = props.community.role;
  if (!mine || person.id === store.me?.id) return [];
  const player = person.displayName;
  const groups: DropdownMenuItem[][] = [];
  if (mine === "owner") {
    const promoted = person.role === "moderator";
    groups.push([
      {
        label: t(promoted ? "community.demote" : "community.promote"),
        icon: promoted ? "i-lucide-shield-off" : "i-lucide-shield",
        onSelect: () => void setRole(person, promoted ? "member" : "moderator"),
      },
      {
        label: t("community.transfer"),
        icon: "i-lucide-crown",
        onSelect: async () => {
          const question = t("community.transferConfirm", { name: props.community.name, player });
          if (await confirm(question)) await setRole(person, "owner");
        },
      },
    ]);
  }
  if (canRemove(mine, person.role)) {
    groups.push([
      {
        label: t("community.kick"),
        icon: "i-lucide-user-minus",
        onSelect: async () => {
          if (await confirm(t("community.kickConfirm", { player })))
            await act(() => $fetch(`${base.value}/members/${person.id}`, { method: "DELETE" }));
        },
      },
      {
        label: t("community.ban"),
        icon: "i-lucide-ban",
        color: "error",
        onSelect: async () => {
          if (await confirm(t("community.banConfirm", { player })))
            await act(() => $fetch(`${base.value}/bans/${person.id}`, { method: "PUT" }));
        },
      },
    ]);
  }
  return groups;
}
const line = usePresenceLine();
const groups = computed(() => {
  const people = props.community.membership?.people ?? [];
  const inState = (state?: string) => people.filter((person) => person.presence?.state === state);
  return [
    { key: "playing", people: inState("playing") },
    { key: "available", people: inState("available") },
    { key: "others", people: inState() },
  ].filter((group) => group.people.length);
});
</script>

<template>
  <div class="grid content-start gap-6">
    <section v-for="group in groups" :key="group.key">
      <h2 class="mb-1 font-sans text-sm font-semibold text-muted">
        {{ $t(`community.group.${group.key}`, { n: group.people.length }) }}
      </h2>
      <ul>
        <li v-for="person in group.people" :key="person.id" class="group flex items-center py-1.5">
          <NuxtLink :to="`/u/${person.username}`" class="flex min-w-0 grow items-center gap-3">
            <PlayerAvatar :player="person" :presence="person.presence" />
            <span class="min-w-0">
              <span class="flex items-center gap-1.5">
                <span class="truncate font-medium" :class="{ 'text-muted': !person.presence }">
                  {{ person.displayName }}
                </span>
                <!-- Le rôle ne se dit que s'il distingue -->
                <UIcon
                  v-if="person.role !== 'member'"
                  :name="person.role === 'owner' ? 'i-lucide-crown' : 'i-lucide-shield'"
                  class="size-3.5 shrink-0 text-muted"
                  role="img"
                  :aria-label="$t(`community.role.${person.role}`)"
                />
              </span>
              <span v-if="person.presence" class="block truncate text-sm text-muted">
                {{ line(person.presence) }}
              </span>
            </span>
          </NuxtLink>
          <UDropdownMenu
            v-if="actions(person).length"
            :items="actions(person)"
            :content="{ align: 'end' }"
          >
            <UButton
              class="md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100 md:data-[state=open]:opacity-100"
              size="sm"
              color="neutral"
              variant="ghost"
              icon="i-lucide-ellipsis"
              :aria-label="$t('community.actions', { player: person.displayName })"
            />
          </UDropdownMenu>
        </li>
      </ul>
    </section>
  </div>
</template>
