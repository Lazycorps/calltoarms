import { consumeBudget } from "../utils/apiBudget";
import { secretsConfigured } from "../utils/secretBox";
import { titleKey } from "./titles";
import {
  PlatformAuthError,
  PlatformBusyError,
  type PlatformConnector,
  type PlatformGame,
  type PlatformProfile,
  ServiceAccountError,
} from "./types";

/**
 * PlayStation Network, API non officielle. Un seul compte dédié lit ce que les joueurs montrent à
 * tout le monde : aucun joueur ne confie son jeton. Adresses reprises du projet `psn-api`, appelées
 * directement pour distinguer profil privé, quota et jeton expiré.
 */
const DAILY_CALLS = 10_000;
/** Un appel toutes les 3 s au plus : environ 300 par quart d'heure, la limite observée */
const GAP_MS = 3000;
/** Application Android de Sony, publique et commune à tous les clients non officiels */
const CLIENT_ID = "09515159-7237-4370-9b40-3806e67c0891";
const CLIENT_AUTH =
  "Basic MDk1MTUxNTktNzIzNy00MzcwLTliNDAtMzgwNmU2N2MwODkxOnVjUGprYTV0bnRCMktxc1A=";
const REDIRECT_URI = "com.scee.psxandroid.scecompcall://redirect";
const SCOPE = "psn:mobile.v2.core psn:clientapp";

/** PSN_MOCK_URL redirige tous les services vers le serveur simulé */
const service = (host: string) =>
  process.env.PSN_MOCK_URL ? `${process.env.PSN_MOCK_URL}/${host}` : `https://${host}`;

export interface PsnCredentials {
  accessToken: string;
  /** Fin du jeton d'accès, environ une heure */
  expiresAt: number;
  refreshToken: string;
  /** Au-delà, il faut saisir un nouveau NPSSO, environ deux mois */
  refreshExpiresAt: number;
}

class PsnError extends Error {
  constructor(readonly status: number) {
    super(`PSN : ${status}`);
  }
}

let queue: Promise<unknown> = Promise.resolve();
/** Appels un par un et espacés dans chaque processus, pour ménager le compte dédié */
function paced<T>(call: () => Promise<T>): Promise<T> {
  const result = queue.then(call);
  const gap = process.env.PSN_MOCK_URL ? 0 : GAP_MS;
  queue = result.catch(() => {}).then(() => new Promise((resolve) => setTimeout(resolve, gap)));
  return result;
}

async function send(url: string, init: RequestInit): Promise<Response> {
  if (!(await consumeBudget("playstation", DAILY_CALLS))) throw new PlatformBusyError("quota");
  const response = await paced(
    async () => await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) }),
  );
  if (response.status === 429 || response.status === 503) {
    throw new PlatformBusyError(String(response.status));
  }
  return response;
}

const oauth = () => `${service("ca.account.sony.com")}/api/authz/v3/oauth`;

async function tokens(params: Record<string, string>): Promise<PsnCredentials> {
  const response = await send(`${oauth()}/token`, {
    method: "POST",
    headers: { Authorization: CLIENT_AUTH },
    body: new URLSearchParams({ token_format: "jwt", ...params }),
  });
  // Une panne de Sony n'est pas un refus : garder les jetons et réessayer plus tard
  if (response.status >= 500) throw new PlatformBusyError(String(response.status));
  const data = (await response.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    refresh_token?: string;
    refresh_token_expires_in?: number;
  };
  if (!data.access_token || !data.refresh_token) throw new PlatformAuthError("jeton refusé");
  return {
    accessToken: data.access_token,
    // Renouvelé cinq minutes avant la fin
    expiresAt: Date.now() + ((data.expires_in ?? 3600) - 300) * 1000,
    refreshToken: data.refresh_token,
    refreshExpiresAt: Date.now() + (data.refresh_token_expires_in ?? 60 * 86_400) * 1000,
  };
}

/** Ouvre une session pour le compte dédié. Le NPSSO n'est utilisé qu'ici, jamais enregistré. */
export async function loginPsn(npsso: string): Promise<PsnCredentials> {
  const query = new URLSearchParams({
    access_type: "offline",
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    response_type: "code",
    scope: SCOPE,
  });
  const response = await send(`${oauth()}/authorize?${query}`, {
    headers: { Cookie: `npsso=${npsso}` },
    redirect: "manual",
  });
  if (response.status >= 500) throw new PlatformBusyError(String(response.status));
  const code = /[?&]code=([^&]+)/.exec(response.headers.get("location") ?? "")?.[1];
  if (!code) throw new PlatformAuthError("NPSSO refusé");
  return await tokens({
    grant_type: "authorization_code",
    code: decodeURIComponent(code),
    redirect_uri: REDIRECT_URI,
  });
}

export const renewPsn = (current: PsnCredentials): Promise<PsnCredentials> =>
  tokens({ grant_type: "refresh_token", refresh_token: current.refreshToken, scope: SCOPE });

async function api<T>(host: string, path: string, token: string): Promise<T> {
  const response = await send(`${service(host)}${path}`, {
    headers: { Authorization: `Bearer ${token}`, "Accept-Language": "fr-FR" },
  });
  if (response.status === 401) throw new ServiceAccountError("401");
  if (!response.ok) throw new PsnError(response.status);
  return (await response.json()) as T;
}
const mobile = <T>(path: string, token: string) => api<T>("m.np.playstation.com", path, token);

/** Résultat, ou null si PSN répond par l'un de ces statuts */
const orNull = <T>(call: Promise<T>, ...statuses: number[]): Promise<T | null> =>
  call.catch((error: unknown) => {
    if (error instanceof PsnError && statuses.includes(error.status)) return null;
    throw error;
  });

export type PsnProfile = Omit<PlatformProfile, "playing"> & {
  /** null : PSN ne donne pas ce texte ; "" : le joueur n'a rien écrit */
  aboutMe: string | null;
};

const toProfile = (row: {
  accountId: string;
  onlineId: string;
  aboutMe?: string;
  avatars?: { size: string; url: string }[];
}): PsnProfile => ({
  externalId: row.accountId,
  displayName: row.onlineId,
  avatarUrl:
    (row.avatars?.find((item) => item.size === "l") ?? row.avatars?.[0])?.url.replace(
      /^http:/,
      "https:",
    ) ?? null,
  profileUrl: null,
  aboutMe: row.aboutMe ?? null,
});

/** Joueur portant ce pseudo ; « me » pour le compte dédié. null s'il n'existe pas. */
export async function findPsnPlayer(token: string, onlineId: string): Promise<PsnProfile | null> {
  const found = await orNull(
    api<{
      profile: {
        accountId: string;
        onlineId: string;
        aboutMe?: string;
        avatarUrls?: { size: string; avatarUrl: string }[];
      };
    }>(
      "us-prof.np.community.playstation.net",
      `/userProfile/v1/users/${encodeURIComponent(onlineId)}/profile2?fields=onlineId,accountId,avatarUrls,aboutMe`,
      token,
    ),
    404,
  );
  if (!found) return null;
  const { avatarUrls, ...profile } = found.profile;
  return toProfile({
    ...profile,
    avatars: avatarUrls?.map((item) => ({ size: item.size, url: item.avatarUrl })),
  });
}

/** Relu par identifiant : le pseudo peut changer entre la demande et la vérification */
export async function readPsnProfile(token: string, accountId: string): Promise<PsnProfile | null> {
  const row = await orNull(
    mobile<Omit<Parameters<typeof toProfile>[0], "accountId">>(
      `/api/userProfile/v1/internal/users/${accountId}/profiles`,
      token,
    ),
    403,
    404,
  );
  return row && toProfile({ ...row, accountId });
}

/**
 * Textes « À propos » d'un joueur. Sony les donne à deux adresses, dont l'une peut être vide ou en
 * retard. La seconde se lit par pseudo : elle ne compte que si c'est bien le même compte.
 */
export async function readPsnAbout(
  token: string,
  player: { externalId: string; onlineId: string },
) {
  const byId = await readPsnProfile(token, player.externalId);
  const byName = await findPsnPlayer(token, byId?.displayName ?? player.onlineId);
  const same = byName?.externalId === player.externalId ? byName : null;
  return {
    profile: byId ?? same,
    texts: [byId?.aboutMe, same?.aboutMe].filter((text) => text != null),
  };
}

/** Durée ISO 8601 ("PT228H56M33S") en minutes */
export function isoMinutes(duration: string | undefined): number {
  const match = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?)?$/.exec(duration ?? "");
  if (!match) return 0;
  const [days, hours, minutes, seconds] = match.slice(1).map((value) => Number(value ?? 0));
  return Math.round(days! * 1440 + hours! * 60 + minutes! + seconds! / 60);
}

interface PlayedTitle {
  titleId: string;
  name: string;
  imageUrl?: string;
  category?: string;
  concept?: { id?: number };
  firstPlayedDateTime?: string;
  lastPlayedDateTime?: string;
  playDuration?: string;
}
interface TrophyTitle {
  npServiceName: "trophy" | "trophy2";
  npCommunicationId: string;
  trophyTitleName: string;
  trophyTitleIconUrl?: string;
  trophyTitlePlatform: string;
  lastUpdatedDateTime?: string;
  progress?: number;
}

/** Toutes les pages d'une liste ; null si le joueur la garde privée */
async function pages<K extends string, T>(path: string, key: K, size: number, token: string) {
  const all: T[] = [];
  for (let offset: number | null = 0; offset !== null && all.length < 5000;) {
    const page: (Record<K, T[]> & { nextOffset?: number | null }) | null = await orNull(
      mobile<Record<K, T[]> & { nextOffset?: number | null }>(
        `${path}${path.includes("?") ? "&" : "?"}limit=${size}&offset=${offset}`,
        token,
      ),
      403,
    );
    if (!page) return null;
    all.push(...(page[key] ?? []));
    // Une position qui n'avance pas ferait boucler sans fin
    const next: number = page.nextOffset ?? 0;
    offset = next > offset ? next : null;
  }
  return all;
}

const date = (value: string | undefined) => (value ? new Date(value) : null);
const isRecent = (value: string | undefined) =>
  value !== undefined && Date.parse(value) > Date.now() - 14 * 86_400_000;
const isPs5 = (title: PlayedTitle) => title.category?.startsWith("ps5") ?? false;
/** Les listes de trophées portent parfois « Trophées » en plus du nom du jeu */
const trophyKey = (name: string) =>
  titleKey(name.replace(/^troph(?:ées|ies)\s+(?:de\s+)?|\s+troph(?:ées|ies|y set)$/gi, ""));

/** Rattache par identifiant ce que les noms n'ont pas permis de rattacher */
async function mapTrophies(accountId: string, titles: PlayedTitle[], token: string) {
  const found = new Map<string, string>();
  for (let i = 0; i < Math.min(titles.length, 50); i += 5) {
    const ids = titles.slice(i, i + 5).map((title) => title.titleId);
    const page = await orNull(
      mobile<{ titles?: { npTitleId: string; trophyTitles?: { npCommunicationId: string }[] }[] }>(
        `/api/trophy/v1/users/${accountId}/titles/trophyTitles?npTitleIds=${encodeURIComponent(ids.join(","))}`,
        token,
      ),
      403,
      404,
    );
    for (const title of page?.titles ?? []) {
      const id = title.trophyTitles?.[0]?.npCommunicationId;
      if (id) found.set(title.npTitleId, id);
    }
  }
  return found;
}

const POINTS: Record<string, number> = { platinum: 300, gold: 90, silver: 30, bronze: 15 };

export const playstation: PlatformConnector = {
  platform: "playstation",
  configured: secretsConfigured,
  // Deux appels espacés par jeu : de petits lots, pour laisser passer les autres joueurs
  achievementBatch: { size: 10, pauseSeconds: 30 },

  async fetchLibrary({ externalId, authorization = "" }): Promise<PlatformGame[] | null> {
    const played = await pages<"titles", PlayedTitle>(
      `/api/gamelist/v2/users/${externalId}/titles?categories=ps4_game,ps5_native_game`,
      "titles",
      200,
      authorization,
    );
    const trophies = await pages<"trophyTitles", TrophyTitle>(
      `/api/trophy/v1/users/${externalId}/trophyTitles`,
      "trophyTitles",
      800,
      authorization,
    );
    if (!played && !trophies) return null;

    const left = new Map((trophies ?? []).map((item) => [item.npCommunicationId, item]));
    const matched = new Map<string, TrophyTitle>();
    for (const title of played ?? []) {
      const trophy = [...left.values()].find(
        (item) =>
          item.trophyTitlePlatform.includes(isPs5(title) ? "PS5" : "PS4") &&
          trophyKey(item.trophyTitleName) === titleKey(title.name),
      );
      if (!trophy) continue;
      matched.set(title.titleId, trophy);
      left.delete(trophy.npCommunicationId);
    }
    const orphans = (played ?? []).filter((title) => !matched.has(title.titleId));
    if (
      orphans.length &&
      [...left.values()].some((item) => /PS[45]/.test(item.trophyTitlePlatform))
    ) {
      for (const [titleId, id] of await mapTrophies(externalId, orphans, authorization)) {
        const trophy = left.get(id);
        if (!trophy) continue;
        matched.set(titleId, trophy);
        left.delete(id);
      }
    }
    const achievementSet = (item: TrophyTitle) => ({
      externalId: `${item.npServiceName}:${item.npCommunicationId}`,
      mark: `${item.lastUpdatedDateTime ?? ""}:${item.progress ?? 0}`,
    });
    return [
      ...(played ?? []).map((title) => {
        const trophy = matched.get(title.titleId);
        return {
          externalId: title.titleId,
          name: title.name,
          storeId: title.concept?.id ? String(title.concept.id) : null,
          coverUrl: title.imageUrl,
          devices: [isPs5(title) ? "PS5" : "PS4"],
          playtimeMinutes: isoMinutes(title.playDuration),
          // PSN ne donne qu'un total : il n'est récent à coup sûr que si le jeu l'est aussi
          recentMinutes: isRecent(title.firstPlayedDateTime) ? isoMinutes(title.playDuration) : 0,
          lastPlayedAt: date(title.lastPlayedDateTime),
          achievements: Boolean(trophy),
          ...(trophy ? { achievementSet: achievementSet(trophy) } : {}),
        };
      }),
      // PS3 et PS Vita, ou temps de jeu privé : le jeu n'est connu que par ses trophées
      ...[...left.values()].map((item) => ({
        externalId: item.npCommunicationId,
        name: item.trophyTitleName,
        coverUrl: item.trophyTitleIconUrl,
        devices: item.trophyTitlePlatform.split(","),
        playtimeMinutes: 0,
        recentMinutes: 0,
        lastPlayedAt: date(item.lastUpdatedDateTime),
        achievementSet: achievementSet(item),
      })),
    ];
  },

  async fetchAchievements({ externalId, authorization = "" }, setId, withDefinitions) {
    const [serviceName, id] = setId.split(":") as [string, string];
    const query = `trophyGroups/all/trophies?npServiceName=${serviceName}`;
    const earned = await orNull(
      mobile<{
        trophies?: {
          trophyId: number;
          earned?: boolean;
          earnedDateTime?: string;
          trophyEarnedRate?: string;
        }[];
      }>(`/api/trophy/v1/users/${externalId}/npCommunicationIds/${id}/${query}`, authorization),
      403,
    );
    if (!earned) return null;
    const list = withDefinitions
      ? await mobile<{
          trophies?: {
            trophyId: number;
            trophyHidden?: boolean;
            trophyType: string;
            trophyName?: string;
            trophyDetail?: string;
            trophyIconUrl?: string;
          }[];
        }>(`/api/trophy/v1/npCommunicationIds/${id}/${query}`, authorization)
      : null;
    const rates = new Map(
      (earned.trophies ?? []).map((item) => [item.trophyId, Number(item.trophyEarnedRate)]),
    );
    return {
      definitions:
        list?.trophies?.map((item) => {
          const rate = rates.get(item.trophyId);
          return {
            key: String(item.trophyId),
            name: item.trophyName || `#${item.trophyId}`,
            description: item.trophyDetail || null,
            iconUrl: item.trophyIconUrl ?? null,
            hidden: item.trophyHidden ?? false,
            rarity: rate !== undefined && Number.isFinite(rate) ? rate : null,
            points: POINTS[item.trophyType] ?? null,
          };
        }) ?? null,
      unlocked: (earned.trophies ?? [])
        .filter((item) => item.earned)
        .map((item) => ({ key: String(item.trophyId), at: date(item.earnedDateTime) })),
    };
  },
};
