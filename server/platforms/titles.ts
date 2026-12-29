/**
 * Nom comparable entre un magasin et IGDB : marques, support et ponctuation retirés.
 * Volontairement strict, « Edition Deluxe » reste : mieux vaut une fiche provisoire qu'un mauvais jeu.
 */
export function cleanTitle(name: string): string {
  return name
    .replaceAll(/[™®©]/g, "")
    .replaceAll(
      /\s*[([]?\b(?:for\s+)?(?:Windows(?:\s+(?:1[01]|Edition))?|PC|Xbox\s+(?:One|360|Series\s+X\s*[|/&]\s*S)|PS[345]|PS\s?Vita|PlayStation\s?[345])\b[)\]]?(?:\s*&\s*PS5)?\s*$/gi,
      "",
    )
    .replaceAll(/\s+/g, " ")
    .replace(/\s*[-–:]\s*$/, "")
    .trim();
}

/** Année ajoutée au nom pour distinguer deux jeux : "Microsoft Flight Simulator (2020)" */
export function splitYear(name: string): { name: string; year: number | null } {
  const match = /^(.+?)\s*\(((?:19|20)\d\d)\)$/.exec(cleanTitle(name));
  return match
    ? { name: match[1]!, year: Number(match[2]) }
    : { name: cleanTitle(name), year: null };
}

/** Clé de comparaison : sans accents, casse ni ponctuation */
export const titleKey = (name: string) =>
  cleanTitle(name)
    .normalize("NFKD")
    .replaceAll(/\p{M}/gu, "")
    .toLowerCase()
    .replaceAll("&", "and")
    .replaceAll(/[^\p{L}\p{N}]+/gu, "");
