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
/** Le rôle ne se dit que s'il distingue */
const detail = (person: CommunityPerson) =>
  person.role === "member" ? `@${person.username}` : t(`community.role.${person.role}`);
</script>

<template>
  <section>
    <SectionHead :title="$t('community.people')" />
    <ul class="divide-y divide-default">
      <PlayerRow
        v-for="person in community.membership?.people"
        :key="person.id"
        :player="person"
        :detail="detail(person)"
      >
        <PresenceText v-if="person.presence" class="min-w-0" :presence="person.presence" />
        <UDropdownMenu
          v-if="actions(person).length"
          :items="actions(person)"
          :content="{ align: 'end' }"
        >
          <UButton
            color="neutral"
            variant="ghost"
            icon="i-lucide-ellipsis"
            :aria-label="$t('community.actions', { player: person.displayName })"
          />
        </UDropdownMenu>
      </PlayerRow>
    </ul>
  </section>
</template>
