import { dayIn } from "#shared/utils/time";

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
    date: (iso: string) => format(iso, { day: "numeric", month: "short", year: "numeric" }),
    month: (iso: string) => format(iso, { month: "long", year: "numeric" }),
    /** Jour civil ("2026-07-14"), sans conversion de fuseau */
    civilDay: (day: string, short = false) => {
      const today = dayIn(new Date(), timeZone.value);
      const days = Math.round((Date.parse(day) - Date.parse(today)) / 86_400_000);
      if (days === 0 || days === -1) return capitalize(relative("day", days));
      const text = new Intl.DateTimeFormat("fr", {
        timeZone: "UTC",
        day: "numeric",
        month: short ? "short" : "long",
        ...(short ? {} : { weekday: "long" }),
        ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }),
      }).format(new Date(day));
      return capitalize(text);
    },
    ago: (iso: string) => relativeTime(new Date(iso).getTime() - Date.now()),
    number: (value: number) => new Intl.NumberFormat("fr").format(value),
    /** Pourcentage de joueurs : une décimale quand c'est rare */
    percent: (value: number) =>
      new Intl.NumberFormat("fr", { maximumFractionDigits: value < 10 ? 1 : 0 }).format(value),
    hours: (minutes: number) =>
      new Intl.NumberFormat("fr", { maximumFractionDigits: minutes < 600 ? 1 : 0 }).format(
        minutes / 60,
      ),
  };
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const relative = (unit: Intl.RelativeTimeFormatUnit, value: number) =>
  new Intl.RelativeTimeFormat("fr", { numeric: "auto" }).format(value, unit);

function relativeTime(diffMs: number): string {
  const formatter = new Intl.RelativeTimeFormat("fr", { numeric: "auto" });
  const minutes = Math.round(diffMs / 60_000);
  if (Math.abs(minutes) < 60) return formatter.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return formatter.format(hours, "hour");
  const days = Math.round(hours / 24);
  if (Math.abs(days) < 31) return formatter.format(days, "day");
  if (Math.abs(days) < 365) return formatter.format(Math.trunc(days / 30.5), "month");
  return formatter.format(Math.trunc(days / 365), "year");
}
