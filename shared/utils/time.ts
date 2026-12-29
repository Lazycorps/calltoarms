/** Décalage du fuseau à un instant donné, en millisecondes */
function offsetAt(utc: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(new Date(utc));
  const get = (type: string) => Number(parts.find((part) => part.type === type)!.value);
  return (
    Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second")) -
    utc
  );
}

/**
 * Convertit la valeur d'un champ `datetime-local` ("2026-07-14T21:00"), lue dans le fuseau du
 * joueur, en date UTC. Tient compte du passage à l'heure d'été à la date visée.
 */
export function zonedToUtc(local: string, timeZone: string): Date {
  const wall = Date.parse(`${local.slice(0, 16)}:00Z`);
  const guess = wall - offsetAt(wall, timeZone);
  return new Date(wall - offsetAt(guess, timeZone));
}

/** Inverse : valeur d'un champ `datetime-local` dans le fuseau du joueur */
export function utcToZoned(date: Date, timeZone: string): string {
  return new Date(date.getTime() + offsetAt(date.getTime(), timeZone)).toISOString().slice(0, 16);
}

/** Jour civil ("2026-07-14") d'un instant dans un fuseau */
export function dayIn(date: Date, timeZone: string): string {
  return utcToZoned(date, timeZone).slice(0, 10);
}
