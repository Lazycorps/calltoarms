import type { PresenceDTO } from "#shared/types/api";

/** Présence en une courte ligne : « Helldivers 2, depuis 40 min » ou « Jusqu'à 23:00 » */
export function usePresenceLine() {
  const { t } = useI18n();
  const { time } = useFormat();
  const now = useClock(60_000);
  const since = (iso: string) => {
    const minutes = Math.max(1, Math.round((now.value - Date.parse(iso)) / 60_000));
    return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h`;
  };
  return (presence: PresenceDTO, withDuration = false) => {
    if (presence.state === "playing") {
      const game = presence.game?.name ?? t("presence.inGame");
      return withDuration
        ? t("presence.playingSince", { game, time: since(presence.startedAt) })
        : game;
    }
    const until = t("presence.freeUntil", { time: time(presence.expiresAt) });
    const detail = [presence.game?.name, presence.note].filter(Boolean).join(", ");
    return detail ? `${until}, ${detail}` : until;
  };
}
