import { consumeBudget } from "../utils/apiBudget";
import {
  PlatformBusyError,
  type PlatformConnector,
  type PlatformGame,
  type PlatformProfile,
} from "./types";

/** Limite Steam : 100 000 appels par jour. On garde une marge. */
const DAILY_CALLS = 90_000;
export const STEAM_BATCH = 100;

const apiUrl = () => process.env.STEAM_API_URL || "https://api.steampowered.com";
const openIdUrl = () => process.env.STEAM_OPENID_URL || "https://steamcommunity.com/openid/login";
const OPENID_NS = "http://specs.openid.net/auth/2.0";

export const steamConfigured = () => Boolean(process.env.STEAM_API_KEY);

async function call<T>(path: string, params: Record<string, string>): Promise<T> {
  if (!(await consumeBudget("steam", DAILY_CALLS))) throw new PlatformBusyError("quota");
  const url = new URL(`${apiUrl()}/${path}`);
  url.search = new URLSearchParams({ key: process.env.STEAM_API_KEY || "", ...params }).toString();
  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (response.status === 429) throw new PlatformBusyError("429");
  // Ne jamais journaliser l'URL : elle contient la clé
  if (!response.ok) throw new Error(`Steam ${path} : ${response.status}`);
  return (await response.json()) as T;
}

interface Summary {
  steamid: string;
  personaname?: string;
  avatarfull?: string;
  profileurl?: string;
  gameid?: string;
  gameextrainfo?: string;
}

interface OwnedGame {
  appid: number;
  name?: string;
  playtime_forever?: number;
  playtime_2weeks?: number;
  rtime_last_played?: number;
}

export const steam: PlatformConnector = {
  platform: "steam",

  async fetchProfiles(externalIds): Promise<PlatformProfile[]> {
    const { response } = await call<{ response: { players?: Summary[] } }>(
      "ISteamUser/GetPlayerSummaries/v2/",
      { steamids: externalIds.slice(0, STEAM_BATCH).join(",") },
    );
    return (response.players ?? []).map((player) => ({
      externalId: player.steamid,
      displayName: player.personaname ?? null,
      avatarUrl: player.avatarfull ?? null,
      profileUrl: player.profileurl ?? null,
      // gameid sans nom : jeu non Steam ajouté en raccourci, sans fiche exploitable
      playing:
        player.gameid && player.gameextrainfo
          ? { externalId: player.gameid, name: player.gameextrainfo }
          : null,
    }));
  },

  async fetchLibrary(externalId): Promise<PlatformGame[] | null> {
    const { response } = await call<{ response: { game_count?: number; games?: OwnedGame[] } }>(
      "IPlayerService/GetOwnedGames/v1/",
      { steamid: externalId, include_appinfo: "1", include_played_free_games: "1" },
    );
    // Détails privés : la réponse est vide, sans même game_count
    if (response.game_count === undefined) return null;
    return (response.games ?? []).map((game) => ({
      externalId: String(game.appid),
      name: game.name || `Steam ${game.appid}`,
      playtimeMinutes: game.playtime_forever ?? 0,
      recentMinutes: game.playtime_2weeks ?? 0,
      lastPlayedAt: game.rtime_last_played ? new Date(game.rtime_last_played * 1000) : null,
    }));
  },
};

/** Page Steam où le joueur prouve qu'il possède le compte */
export function steamLoginUrl(returnTo: string, realm: string): string {
  const url = new URL(openIdUrl());
  url.search = new URLSearchParams({
    "openid.ns": OPENID_NS,
    "openid.mode": "checkid_setup",
    "openid.return_to": returnTo,
    "openid.realm": realm,
    "openid.identity": `${OPENID_NS}/identifier_select`,
    "openid.claimed_id": `${OPENID_NS}/identifier_select`,
  }).toString();
  return url.toString();
}

/**
 * Vérifie auprès de Steam la réponse renvoyée par le navigateur ; renvoie le SteamID ou null.
 * Les paramètres viennent du navigateur : sans cette vérification, n'importe qui pourrait
 * s'attribuer le compte d'un autre.
 */
export async function verifySteamLogin(
  query: Record<string, unknown>,
  returnTo: string,
): Promise<string | null> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (key.startsWith("openid.") && typeof value === "string") params.set(key, value);
  }
  const steamId = /^https:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/.exec(
    params.get("openid.claimed_id") ?? "",
  )?.[1];
  const signed = (params.get("openid.signed") ?? "").split(",");
  if (
    !steamId ||
    params.get("openid.mode") !== "id_res" ||
    params.get("openid.return_to") !== returnTo ||
    params.get("openid.op_endpoint") !== openIdUrl() ||
    !["claimed_id", "return_to", "op_endpoint", "response_nonce"].every((f) => signed.includes(f))
  ) {
    return null;
  }
  params.set("openid.mode", "check_authentication");
  const response = await fetch(openIdUrl(), {
    method: "POST",
    body: params,
    signal: AbortSignal.timeout(15_000),
  });
  return response.ok && /^is_valid:true$/m.test(await response.text()) ? steamId : null;
}
