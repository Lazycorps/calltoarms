import { utcToZoned } from "#shared/utils/time";

/** Heure proposée pour un jour ("2026-07-14") : celle voulue, ou bientôt si elle est déjà passée */
export function useSessionTime() {
  const { timeZone } = useFormat();
  return (day: string, time = "21:00"): string => {
    const wanted = `${day}T${time}`;
    // Prochaine heure pleine, au moins 30 minutes plus tard
    const soon = `${utcToZoned(new Date(Date.now() + 5_400_000), timeZone.value).slice(0, 14)}00`;
    return wanted > soon ? wanted : soon;
  };
}
