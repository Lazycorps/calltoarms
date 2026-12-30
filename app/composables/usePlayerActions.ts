import type { PlayerCard } from "#shared/types/api";

/** Menu d'un ami : sourdine, retrait, blocage, signalement */
export function usePlayerActions(player: () => PlayerCard & { muted?: boolean }) {
  const { t } = useI18n();
  const live = useLiveStore();
  const { run } = useAction();
  const confirm = useConfirm();
  const report = useReport();

  const mute = () =>
    run(async () => {
      const { id, muted } = player();
      await $fetch("/api/mutes", { method: "PUT", body: { mutedUserId: id, muted: !muted } });
      await live.loadFriends();
    });
  const remove = async () => {
    const { id, displayName } = player();
    if (!(await confirm(t("player.unfriendConfirm", { name: displayName })))) return;
    await run(async () => {
      await $fetch(`/api/friends/${id}`, { method: "DELETE" });
      await live.loadFriends();
    });
  };
  const block = async () => {
    const { id, displayName } = player();
    if (!(await confirm(t("friends.blockConfirm", { name: displayName })))) return;
    await run(async () => {
      await $fetch(`/api/blocks/${id}`, { method: "PUT" });
      await live.loadAll();
      if (useRoute().path.startsWith("/u/")) await navigateTo("/friends");
    }, t("friends.blocked"));
  };

  const isFriend = computed(() => live.friends.some((friend) => friend.id === player().id));
  const items = computed(() => [
    isFriend.value
      ? [
          {
            label: t("hub.open"),
            icon: "i-lucide-library-big",
            to: `/u/${player().username}/library`,
          },
          {
            label: t(player().muted ? "friends.unmute" : "friends.mute"),
            icon: player().muted ? "i-lucide-bell" : "i-lucide-bell-off",
            onSelect: () => void mute(),
          },
          {
            label: t("friends.remove"),
            icon: "i-lucide-user-minus",
            onSelect: () => void remove(),
          },
        ]
      : [],
    [
      {
        label: t("player.report"),
        icon: "i-lucide-flag",
        onSelect: (): void =>
          report.open({ kind: "user", targetUserId: player().id }, player().displayName),
      },
      {
        label: t("friends.block"),
        icon: "i-lucide-ban",
        color: "error" as const,
        onSelect: (): void => void block(),
      },
    ],
  ]);
  return { items };
}
