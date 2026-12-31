import type { LinkedPlatform } from "../../shared/types/api";
import { splitYear, titleKey } from "./titles";
import type { PlatformTitle } from "./types";

/**
 * Catalogue IGDB. Gratuit pour un usage non commercial, 4 requêtes par seconde :
 * web et worker se partagent la limite, d'où une requête toutes les 500 ms par processus.
 */
const INTERVAL_MS = 500;

const apiUrl = () => process.env.IGDB_API_URL || "https://api.igdb.com/v4";
const tokenUrl = () => process.env.TWITCH_TOKEN_URL || "https://id.twitch.tv/oauth2/token";

export const igdbConfigured = () =>
  Boolean(process.env.TWITCH_CLIENT_ID && process.env.TWITCH_CLIENT_SECRET);

export interface IgdbGame {
  id: number;
  name: string;
  slug: string;
  summary?: string;
  first_release_date?: number;
  cover?: { image_id?: string };
  genres?: { name: string }[];
  platforms?: { id?: number; name: string; abbreviation?: string }[];
  game_modes?: number[];
  multiplayer_modes?: { onlinemax?: number; onlinecoopmax?: number }[];
  total_rating_count?: number;
}

const GAME_FIELDS = [
  "name",
  "slug",
  "summary",
  "first_release_date",
  "cover.image_id",
  "genres.name",
  "platforms.name",
  "platforms.abbreviation",
  "game_modes",
  "multiplayer_modes.onlinemax",
  "multiplayer_modes.onlinecoopmax",
  "total_rating_count",
].join(",");

let token: { value: string; expiresAt: number } | null = null;

async function accessToken(): Promise<string> {
  if (token && token.expiresAt > Date.now()) return token.value;
  const response = await fetch(tokenUrl(), {
    method: "POST",
    body: new URLSearchParams({
      client_id: process.env.TWITCH_CLIENT_ID || "",
      client_secret: process.env.TWITCH_CLIENT_SECRET || "",
      grant_type: "client_credentials",
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Twitch token : ${response.status}`);
  const data = (await response.json()) as { access_token: string; expires_in: number };
  token = { value: data.access_token, expiresAt: Date.now() + (data.expires_in - 300) * 1000 };
  return token.value;
}

let nextSlot = 0;

async function waitForSlot(): Promise<void> {
  const now = Date.now();
  const slot = Math.max(now, nextSlot);
  nextSlot = slot + INTERVAL_MS;
  if (slot > now) await new Promise((resolve) => setTimeout(resolve, slot - now));
}

async function query<T>(endpoint: string, body: string): Promise<T[]> {
  await waitForSlot();
  const response = await fetch(`${apiUrl()}/${endpoint}`, {
    method: "POST",
    headers: {
      "Client-ID": process.env.TWITCH_CLIENT_ID || "",
      Authorization: `Bearer ${await accessToken()}`,
      Accept: "application/json",
    },
    body,
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status === 401) token = null;
  if (!response.ok) throw new Error(`IGDB ${endpoint} : ${response.status}`);
  return (await response.json()) as T[];
}

export async function searchIgdb(text: string): Promise<IgdbGame[]> {
  const safe = text.replaceAll(/["\\;]/g, " ").trim();
  if (!safe) return [];
  return await query<IgdbGame>(
    "games",
    `search "${safe}"; fields ${GAME_FIELDS}; where version_parent = null; limit 25;`,
  );
}

export async function fetchIgdbGames(ids: number[]): Promise<IgdbGame[]> {
  const games: IgdbGame[] = [];
  for (let i = 0; i < ids.length; i += 500) {
    const batch = ids.slice(i, i + 500);
    games.push(
      ...(await query<IgdbGame>(
        "games",
        `fields ${GAME_FIELDS}; where id = (${batch.join(",")}); limit 500;`,
      )),
    );
  }
  return games;
}

/** Numéros IGDB des magasins (external_game_sources) */
const STORES: Partial<Record<LinkedPlatform, number>> = { steam: 1, xbox: 11, playstation: 36 };
/** Numéros IGDB des appareils (platforms) */
const PC = 6;
const DEVICES: Record<string, number> = {
  PS3: 9,
  PSVITA: 46,
  PS4: 48,
  PS5: 167,
  Xbox360: 12,
  XboxOne: 49,
  XboxSeries: 169,
  PC,
  Win32: PC,
};
/** À défaut d'appareil connu, tous ceux de la plateforme */
const ANY_DEVICE: Partial<Record<LinkedPlatform, number[]>> = {
  xbox: [PC, 11, 12, 49, 169],
  playstation: [7, 8, 9, 38, 46, 48, 167],
  battlenet: [PC],
};

function devicesOf(platform: LinkedPlatform, title: PlatformTitle): number[] {
  const known = (title.devices ?? []).map((device) => DEVICES[device]).filter((id) => id != null);
  // La console est plus parlante que le PC, où beaucoup de jeux portent le même nom
  const consoles = known.filter((id) => id !== PC);
  if (consoles.length) return consoles;
  return known.length ? known : (ANY_DEVICE[platform] ?? []);
}

/** Identifiant IGDB de chaque jeu reconnu d'après son magasin */
export async function matchStore(
  platform: LinkedPlatform,
  storeIds: string[],
): Promise<Map<string, number>> {
  const matches = new Map<string, number>();
  const valid = storeIds.filter((id) => /^\w{1,40}$/.test(id));
  for (let i = 0; i < valid.length; i += 400) {
    const rows = await query<{ uid: string; game: number }>(
      "external_games",
      `fields uid,game; where external_game_source = ${STORES[platform]} & uid = (${valid
        .slice(i, i + 400)
        .map((id) => `"${id}"`)
        .join(",")}); limit 500;`,
    );
    for (const row of rows) if (!matches.has(row.uid)) matches.set(row.uid, row.game);
  }
  return matches;
}

/** Le français met une espace avant les deux-points, pas IGDB, ou pas toujours */
const spellings = (name: string) => [
  ...new Set([name, name.replaceAll(/\s+:/g, ":"), name.replaceAll(/\s*:/g, " :")]),
];

/**
 * Fiche de chaque jeu d'après son nom exact, sinon un autre nom officiel (abrégé, français…).
 * L'appareil et l'année départagent les homonymes ; s'il en reste plusieurs, aucune n'est choisie.
 */
export async function matchNames<T extends PlatformTitle>(
  platform: LinkedPlatform,
  titles: T[],
): Promise<Map<string, IgdbGame>> {
  const names = [
    ...new Set(
      titles
        .flatMap((title) => spellings(splitYear(title.name).name))
        .map((name) => name.replaceAll(/["\\;*]/g, " ").trim())
        .filter(Boolean),
    ),
  ];
  const official: { key: string; source: IgdbGame }[] = [];
  const others: { key: string; source: IgdbGame }[] = [];
  const aliasFields = `name,${GAME_FIELDS.split(",")
    .map((field) => `game.${field}`)
    .join(",")}`;
  for (let i = 0; i < names.length; i += 20) {
    const any = names
      .slice(i, i + 20)
      .map((name) => `name ~ "${name}"`)
      .join(" | ");
    const games = await query<IgdbGame>(
      "games",
      `fields ${GAME_FIELDS}; where (${any}) & version_parent = null; limit 500;`,
    );
    official.push(...games.map((source) => ({ key: titleKey(source.name), source })));
    for (const endpoint of ["alternative_names", "game_localizations"]) {
      const aliases = await query<{ name: string; game?: IgdbGame }>(
        endpoint,
        `fields ${aliasFields}; where (${any}) & game.version_parent = null; limit 500;`,
      );
      for (const { name, game } of aliases) {
        if (game?.name) others.push({ key: titleKey(name), source: game });
      }
    }
  }
  const result = new Map<string, IgdbGame>();
  for (const title of titles) {
    const { name, year } = splitYear(title.name);
    const devices = devicesOf(platform, title);
    const pick = (list: typeof official) => {
      const candidates = new Map<number, IgdbGame>();
      for (const { key, source } of list) {
        const released = new Date((source.first_release_date ?? 0) * 1000).getUTCFullYear();
        if (
          key === titleKey(name) &&
          source.platforms?.some((item) => devices.includes(item.id ?? 0)) &&
          (!year || released === year)
        ) {
          candidates.set(source.id, source);
        }
      }
      return [...candidates.values()];
    };
    const exact = pick(official);
    const candidates = exact.length ? exact : pick(others);
    if (candidates.length === 1) result.set(title.externalId, candidates[0]!);
  }
  return result;
}

/** Jeux les plus joués : 3 = « Playing » sur IGDB, 5 = pic de joueurs Steam sur 24 h */
const POPULARITY_TYPES = [3, 5];

export async function fetchPopular(): Promise<{ gameId: number; score: number }[]> {
  const scores = new Map<number, number>();
  for (const type of POPULARITY_TYPES) {
    const rows = await query<{ game_id: number; value: number }>(
      "popularity_primitives",
      `fields game_id,value; where popularity_type = ${type}; sort value desc; limit 50;`,
    );
    // Les échelles diffèrent d'un type à l'autre : seul le rang compte
    rows.forEach((row, index) => {
      scores.set(row.game_id, (scores.get(row.game_id) ?? 0) + (50 - index) / 50);
    });
  }
  return [...scores].map(([gameId, score]) => ({ gameId, score }));
}
