/** Dates affichées dans le fuseau choisi par le joueur */
export function useFormat() {
  const store = useMeStore();
  const timeZone = computed(() => store.me?.timezone ?? "Europe/Luxembourg");
  const format = (iso: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("fr", { timeZone: timeZone.value, ...options }).format(new Date(iso));
  return {
    timeZone,
    time: (iso: string) => format(iso, { hour: "2-digit", minute: "2-digit" }),
    day: (iso: string) => format(iso, { weekday: "long", day: "numeric", month: "long" }),
    dateTime: (iso: string) =>
      format(iso, {
        weekday: "short",
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      }),
    month: (iso: string) => format(iso, { month: "long", year: "numeric" }),
    ago: (iso: string) => relativeTime(new Date(iso).getTime() - Date.now()),
    hours: (minutes: number) =>
      new Intl.NumberFormat("fr", { maximumFractionDigits: minutes < 600 ? 1 : 0 }).format(
        minutes / 60,
      ),
  };
}

function relativeTime(diffMs: number): string {
  const formatter = new Intl.RelativeTimeFormat("fr", { numeric: "auto" });
  const minutes = Math.round(diffMs / 60_000);
  if (Math.abs(minutes) < 60) return formatter.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return formatter.format(hours, "hour");
  return formatter.format(Math.round(hours / 24), "day");
}
