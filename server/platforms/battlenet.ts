import { randomBytes } from "node:crypto";
import { WOW_GAMES, WOW_REGIONS, type WowGame, type WowRegion } from "../../shared/types/api";
import { consumeBudget } from "../utils/apiBudget";
import { PlatformBusyError, type PlatformConnector, type PlatformGame } from "./types";

/**
 * Battle.net, API officielle. Le joueur se connecte une fois, pour prouver que le compte est le sien
 * et donner ses personnages ; son jeton n'est pas gardé. Ensuite, la clé de Calltoarms suffit.
 * Blizzard ne donne ni temps de jeu, ni jeu en cours, ni liste des jeux possédés.
 * WoW Forever passe par les mêmes adresses, sous un autre espace de noms, que Blizzard ne documente
 * pas : il peut changer sans prévenir.
 */
const DAILY_CALLS = 300_000;
const SCOPE = "openid wow.profile";
const LOCALE = "fr_FR";
/** En dessous, Blizzard ne publie pas de fiche */
const MIN_LEVEL = 10;
/** Personnages suivis par compte et par jeu, les plus hauts niveaux d'abord */
const MAX_CHARACTERS = 20;

/** BATTLENET_MOCK_URL redirige tous les services vers le serveur simulé */
const service = (host: string) =>
  process.env.BATTLENET_MOCK_URL ? `${process.env.BATTLENET_MOCK_URL}/${host}` : `https://${host}`;
const oauthUrl = (step: "authorize" | "token" | "userinfo") =>
  `${service("oauth.battle.net")}/${step}`;

export const battlenetConfigured = () =>
  Boolean(process.env.BATTLENET_CLIENT_ID && process.env.BATTLENET_CLIENT_SECRET);

/** Connexion réussie, mais inutilisable ; `code` est affiché traduit au joueur */
export class BattlenetLinkError extends Error {
  constructor(readonly code: "no_character" | "wow_denied") {
    super(`Battle.net : ${code}`);
  }
}

export interface WowIdentity {
  game: WowGame;
  region: WowRegion;
  characterId: number;
  /** Avec le nom de famille sur Forever */
  name: string;
  /** Type de serveur sur Forever, vide avant la première lecture */
  realm: string;
  /** Vide sur Forever */
  realmSlug: string;
  level: number;
}

export interface WowProfile {
  name: string;
  realm: string;
  level: number;
  className: string | null;
  race: string | null;
  faction: string | null;
  spec: string | null;
  guild: string | null;
  itemLevel: number | null;
  achievementPoints: number | null;
  lastLoginAt: Date | null;
}

export const newBattlenetState = () => randomBytes(24).toString("base64url");

export function battlenetLoginUrl(state: string, redirectUri: string): string {
  const url = new URL(oauthUrl("authorize"));
  url.search = new URLSearchParams({
    client_id: process.env.BATTLENET_CLIENT_ID || "",
    response_type: "code",
    redirect_uri: redirectUri,
    scope: SCOPE,
    state,
  }).toString();
  return url.toString();
}

async function send(url: string, init: RequestInit): Promise<Response> {
  if (!(await consumeBudget("battlenet", DAILY_CALLS))) throw new PlatformBusyError("quota");
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });
  if (response.status === 429 || response.status >= 500) {
    throw new PlatformBusyError(String(response.status));
  }
  return response;
}

async function requestToken(params: Record<string, string>) {
  const { BATTLENET_CLIENT_ID: id = "", BATTLENET_CLIENT_SECRET: secret = "" } = process.env;
  const response = await send(oauthUrl("token"), {
    method: "POST",
    headers: { Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}` },
    body: new URLSearchParams(params),
  });
  if (!response.ok) throw new Error(`Battle.net token : ${response.status}`);
  return (await response.json()) as { access_token: string; expires_in: number; scope?: string };
}

let appToken: { value: string; expiresAt: number } | null = null;

async function getAppToken(): Promise<string> {
  if (appToken && appToken.expiresAt > Date.now()) return appToken.value;
  const data = await requestToken({ grant_type: "client_credentials" });
  appToken = {
    value: data.access_token,
    expiresAt: Date.now() + (data.expires_in - 300) * 1000,
  };
  return appToken.value;
}

/** null : introuvable, ou masqué par le joueur dans ses réglages Battle.net */
async function profile<T>(
  { game, region }: Pick<WowIdentity, "game" | "region">,
  path: string,
  token: string,
): Promise<T | null> {
  const url = new URL(`${service(`${region}.api.blizzard.com`)}/profile${path}`);
  url.search = new URLSearchParams({
    namespace: game === "forever" ? `profile-forever-${region}` : `profile-${region}`,
    locale: LOCALE,
  }).toString();
  const response = await send(url.toString(), { headers: { Authorization: `Bearer ${token}` } });
  if (response.status === 404 || response.status === 403) return null;
  if (response.status === 401) appToken = null;
  if (!response.ok) throw new Error(`Battle.net ${region} : ${response.status}`);
  return (await response.json()) as T;
}

interface AccountProfile {
  wow_accounts?: {
    characters?: {
      id: number;
      name: string;
      surname?: string;
      level: number;
      realm?: { name: string; slug: string };
    }[];
  }[];
}

/** Fin de la connexion : compte Battle.net et personnages, toutes régions confondues */
export async function finishBattlenetLogin(code: string, redirectUri: string) {
  const token = await requestToken({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
  });
  // Le joueur peut décocher l'accès à WoW sur la page de Blizzard
  if (token.scope !== undefined && !token.scope.split(/[\s,]+/).includes("wow.profile")) {
    throw new BattlenetLinkError("wow_denied");
  }
  const response = await send(oauthUrl("userinfo"), {
    headers: { Authorization: `Bearer ${token.access_token}` },
  });
  if (!response.ok) throw new Error(`Battle.net userinfo : ${response.status}`);
  const account = (await response.json()) as { id: number; battletag?: string };

  const sources = WOW_GAMES.flatMap((game) => WOW_REGIONS.map((region) => ({ game, region })));
  const replies = await Promise.allSettled(
    sources.map(async (source) => ({
      ...source,
      data: await profile<AccountProfile>(source, "/user/wow", token.access_token),
    })),
  );
  const read = replies.flatMap((reply) => (reply.status === "fulfilled" ? [reply.value] : []));
  const found = read
    .flatMap(({ game, region, data }) =>
      (data?.wow_accounts ?? [])
        .flatMap((item) => item.characters ?? [])
        .map(({ id, name, surname, level, realm }): WowIdentity => ({
          game,
          region,
          characterId: id,
          name: surname ? `${name} ${surname}` : name,
          level,
          realm: realm?.name ?? "",
          realmSlug: realm?.slug ?? "",
        })),
    )
    .filter((character) => character.level >= MIN_LEVEL)
    .sort((a, b) => b.level - a.level);
  const characters = WOW_GAMES.flatMap((game) =>
    found.filter((character) => character.game === game).slice(0, MAX_CHARACTERS),
  );
  if (!characters.length) {
    // Une région en panne ne prouve pas que le joueur n'a aucun personnage
    const failed = replies.find((reply) => reply.status === "rejected");
    if (failed) throw failed.reason;
    throw new BattlenetLinkError("no_character");
  }
  return {
    profile: {
      externalId: String(account.id),
      displayName: account.battletag ?? null,
      avatarUrl: null,
      profileUrl: null,
    },
    characters,
    /** Jeux et régions qui ont répondu : ailleurs, une absence ne veut rien dire */
    sources: read.map(({ game, region }) => ({ game, region })),
  };
}

type WowAddress = Pick<WowIdentity, "game" | "region" | "realmSlug" | "name">;

/** Royaume et nom, ou prénom et nom sur Forever, tels que Blizzard les écrit dans ses adresses */
const slugOf = ({ game, realmSlug, name }: WowAddress) =>
  (game === "forever" ? [name.replace(" ", "-")] : [realmSlug, name])
    .map((part) => encodeURIComponent(part.toLowerCase()))
    .join("/");
const pathOf = (character: WowAddress) => `/wow/character/${slugOf(character)}`;

/** Page publique du personnage dans l'Armurerie de Blizzard */
export const armoryUrl = (character: WowAddress) =>
  `https://worldofwarcraft.blizzard.com/fr-fr/${
    character.game === "forever" ? "forever" : "worldsoul"
  }/${character.region}/armory/character/${slugOf(character)}`;

interface Specializations {
  specialization_groups?: {
    is_active: boolean;
    specializations?: { specialization: { name: string }; talents?: { talent_rank: number }[] }[];
  }[];
}

/** Forever n'a pas de spécialisation active : celle qui a le plus de points de talent */
function mainTree(data: Specializations | null): string | null {
  const group = data?.specialization_groups?.find((item) => item.is_active);
  const trees = (group?.specializations ?? []).map(({ specialization, talents }) => ({
    name: specialization.name,
    points: (talents ?? []).reduce((sum, talent) => sum + talent.talent_rank, 0),
  }));
  const best = trees.sort((a, b) => b.points - a.points)[0];
  return best?.points ? best.name : null;
}

/** Fiche d'un personnage ; null s'il a disparu, changé de nom ou de royaume : il faut l'effacer */
export async function fetchWowProfile(character: WowIdentity): Promise<WowProfile | null> {
  const token = await getAppToken();
  const path = pathOf(character);
  const status = await profile<{ id: number; is_valid: boolean }>(
    character,
    `${path}/status`,
    token,
  );
  if (!status?.is_valid || status.id !== character.characterId) return null;
  const data = await profile<{
    name: string;
    surname?: string;
    level: number;
    realm?: { name: string };
    ruleset?: { name: string };
    character_class?: { name: string };
    race?: { name: string };
    faction?: { name: string };
    active_spec?: { name?: string };
    guild?: { name: string };
    equipped_item_level?: number;
    achievement_points?: number;
    last_login_timestamp?: number;
  }>(character, path, token);
  if (!data) return null;
  const forever = character.game === "forever";
  return {
    name: data.surname ? `${data.name} ${data.surname}` : data.name,
    realm: (forever ? data.ruleset : data.realm)?.name ?? character.realm,
    level: data.level,
    className: data.character_class?.name ?? null,
    race: data.race?.name ?? null,
    faction: data.faction?.name ?? null,
    spec: forever
      ? mainTree(await profile<Specializations>(character, `${path}/specializations`, token))
      : (data.active_spec?.name ?? null),
    guild: data.guild?.name ?? null,
    itemLevel: data.equipped_item_level ?? null,
    achievementPoints: data.achievement_points ?? null,
    lastLoginAt: data.last_login_timestamp ? new Date(data.last_login_timestamp) : null,
  };
}

/** Portrait et cote mythique+, lus pour les seuls personnages montrés */
export async function fetchWowDetails(character: WowIdentity) {
  const token = await getAppToken();
  const path = pathOf(character);
  const [media, keystone] = await Promise.all([
    profile<{ assets?: { key: string; value: string }[] }>(
      character,
      `${path}/character-media`,
      token,
    ),
    profile<{ current_mythic_rating?: { rating: number } }>(
      character,
      `${path}/mythic-keystone-profile`,
      token,
    ),
  ]);
  const avatar = media?.assets?.find((asset) => asset.key === "avatar")?.value;
  return {
    avatarUrl: avatar?.startsWith("https://") ? avatar : null,
    mythicRating: keystone?.current_mythic_rating?.rating ?? null,
  };
}

/** Fiche de chaque jeu dans la bibliothèque */
const GAMES: Record<WowGame, { externalId: string; name: string }> = {
  retail: { externalId: "wow", name: "World of Warcraft" },
  forever: { externalId: "wow-forever", name: "World of Warcraft: Forever" },
};

/** Bibliothèque déduite des personnages ; `lastLogins` : dernière connexion à chaque jeu */
export const wowLibrary = (lastLogins: Map<WowGame, Date | null>): PlatformGame[] =>
  [...lastLogins].map(([game, lastPlayedAt]) => ({
    ...GAMES[game],
    playtimeMinutes: 0,
    recentMinutes: 0,
    lastPlayedAt,
    achievements: false,
  }));

/** Les jeux viennent des personnages enregistrés (`wowService`), pas d'une liste chez Blizzard */
export const battlenet: PlatformConnector = {
  platform: "battlenet",
  configured: battlenetConfigured,
  achievementBatch: { size: 1, pauseSeconds: 1 },
  fetchLibrary: async () => [],
  fetchAchievements: async () => null,
};
