/** Fonds colorés des jeux et des communautés ; tous assez sombres pour du texte blanc */
const TINTS = [
  "#1f5cb0",
  "#a24d18",
  "#76358a",
  "#1c6e4c",
  "#a03553",
  "#224b7a",
  "#3b5866",
  "#1c6272",
  "#8a2c24",
  "#4c3f86",
];

/** Toujours la même couleur pour un même jeu ou une même communauté */
export function tintOf(key: string): string {
  let hash = 0;
  for (const char of key) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
  return TINTS[hash % TINTS.length]!;
}

/** « Pipe de poulpe » donne « PP » : les petits mots ne comptent pas */
export function initialsOf(name: string): string {
  const words = name.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const main = words.filter((word) => word.length > 2);
  const [first = "?", second] = main.length > 1 ? main : words;
  return (second ? first.charAt(0) + second.charAt(0) : first.slice(0, 2)).toUpperCase();
}

/** Bouton posé sur un fond coloré */
export const ON_TINT =
  "bg-night-950 text-white hover:bg-night-800 active:bg-night-800 disabled:bg-night-950 aria-disabled:bg-night-950";
/** Bouton secondaire, au contour visible sur le fond coloré */
export const ON_TINT_OUTLINE =
  "bg-transparent text-white ring ring-inset ring-white/70 hover:bg-white/15 active:bg-white/15 disabled:bg-transparent aria-disabled:bg-transparent";
