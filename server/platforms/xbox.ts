import { createHash, randomBytes } from "node:crypto";
import { consumeBudget } from "../utils/apiBudget";
import { secretsConfigured } from "../utils/secretBox";
import {
  PlatformAuthError,
  PlatformBusyError,
  type PlatformAccess,
  type PlatformConnector,
  type PlatformGame,
} from "./types";

/**
 * Xbox Live, API non officielle. Le joueur se connecte chez Microsoft (OAuth et PKCE), puis le jeton
 * est échangé deux fois : jeton Xbox, puis XSTS, qui signe les appels.
 */
const DAILY_CALLS = 100_000;
const SCOPE = "XboxLive.signin XboxLive.offline_access";
const LANGUAGE = "fr-FR";
/** Versions des services autres que 2 ; les succès ne donnent leur rareté qu'en version 4 */
const VERSIONS: Record<string, string> = {
  "achievements.xboxlive.com": "4",
  "userpresence.xboxlive.com": "3",
};

/** XBOX_MOCK_URL redirige tous les services vers le serveur simulé */
const service = (host: string) =>
  process.env.XBOX_MOCK_URL ? `${process.env.XBOX_MOCK_URL}/${host}` : `https://${host}`;
const oauthUrl = (step: "authorize" | "token") =>
  `${service("login.microsoftonline.com")}/consumers/oauth2/v2.0/${step}`;

export const xboxConfigured = () =>
  Boolean(process.env.MICROSOFT_CLIENT_ID && process.env.MICROSOFT_CLIENT_SECRET) &&
  secretsConfigured();

export interface XboxCredentials {
  refreshToken: string;
  authorization: string;
  expiresAt: number;
}

export interface XboxRequest {
  state: string;
  verifier: string;
}

/** Refus de Xbox Live à la liaison ; `code` est affiché traduit au joueur */
export class XboxLinkError extends Error {
  constructor(readonly code: "no_profile" | "child" | "country" | "refused") {
    super(`Xbox : ${code}`);
  }
}
const XERR: Record<number, XboxLinkError["code"]> = {
  2148916233: "no_profile",
  2148916235: "country",
  2148916236: "child",
  2148916237: "child",
  2148916238: "child",
};

export const newXboxRequest = (): XboxRequest => ({
  state: randomBytes(24).toString("base64url"),
  verifier: randomBytes(32).toString("base64url"),
});

export function xboxLoginUrl(request: XboxRequest, redirectUri: string): string {
  const url = new URL(oauthUrl("authorize"));
  url.search = new URLSearchParams({
    client_id: process.env.MICROSOFT_CLIENT_ID || "",
    response_type: "code",
    redirect_uri: redirectUri,
    scope: SCOPE,
    state: request.state,
    response_mode: "query",
    prompt: "select_account",
    code_challenge: createHash("sha256").update(request.verifier).digest("base64url"),
    code_challenge_method: "S256",
  }).toString();
  return url.toString();
}

async function send(url: string, init: RequestInit): Promise<Response> {
  if (!(await consumeBudget("xbox", DAILY_CALLS))) throw new PlatformBusyError("quota");
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });
  if (response.status === 429 || response.status === 503) {
    throw new PlatformBusyError(String(response.status));
  }
  return response;
}

async function microsoftTokens(params: Record<string, string>) {
  const response = await send(oauthUrl("token"), {
    method: "POST",
    body: new URLSearchParams({
      client_id: process.env.MICROSOFT_CLIENT_ID || "",
      client_secret: process.env.MICROSOFT_CLIENT_SECRET || "",
      scope: SCOPE,
      ...params,
    }),
  });
  const data = (await response.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    error?: string;
  };
  // Seul `invalid_grant` concerne le joueur ; le reste est une erreur de configuration
  if (data.error === "invalid_grant") throw new PlatformAuthError("invalid_grant");
  if (!response.ok || !data.access_token) {
    throw new Error(`Microsoft token : ${response.status} ${data.error ?? ""}`);
  }
  return { accessToken: data.access_token, refreshToken: data.refresh_token };
}

interface XboxToken {
  Token: string;
  NotAfter: string;
  DisplayClaims: { xui: { uhs: string; xid?: string }[] };
}

async function xboxToken(url: string, relyingParty: string, properties: object) {
  const response = await send(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      RelyingParty: relyingParty,
      TokenType: "JWT",
      Properties: properties,
    }),
  });
  if (!response.ok) {
    const { XErr } = (await response.json().catch(() => ({}))) as { XErr?: number };
    throw new XboxLinkError((XErr && XERR[XErr]) || "refused");
  }
  return (await response.json()) as XboxToken;
}

async function authorize(accessToken: string) {
  const user = await xboxToken(
    `${service("user.auth.xboxlive.com")}/user/authenticate`,
    "http://auth.xboxlive.com",
    { AuthMethod: "RPS", SiteName: "user.auth.xboxlive.com", RpsTicket: `d=${accessToken}` },
  );
  const xsts = await xboxToken(
    `${service("xsts.auth.xboxlive.com")}/xsts/authorize`,
    "http://xboxlive.com",
    { UserTokens: [user.Token], SandboxId: "RETAIL" },
  );
  const { uhs, xid } = xsts.DisplayClaims.xui[0]!;
  return {
    xuid: xid,
    authorization: `XBL3.0 x=${uhs};${xsts.Token}`,
    // Renouvelé dix minutes avant la fin
    expiresAt: new Date(xsts.NotAfter).getTime() - 10 * 60_000,
  };
}

async function api<T>(host: string, path: string, authorization: string, body?: object) {
  const response = await send(`${service(host)}${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: authorization,
      "x-xbl-contract-version": VERSIONS[host] ?? "2",
      "Accept-Language": LANGUAGE,
      "Content-Type": "application/json",
    },
    body: body && JSON.stringify(body),
  });
  if (response.status === 401) throw new PlatformAuthError("401");
  if (!response.ok) throw new Error(`Xbox ${host} : ${response.status}`);
  return (await response.json()) as T;
}

/** Titres au premier plan, console ou PC. Peut contenir l'accueil, une application ou un jeu Steam. */
export async function fetchXboxTitles(access: PlatformAccess): Promise<string[]> {
  const { devices } = await api<{
    devices?: { titles?: { id: string; state?: string; placement?: string }[] }[];
  }>(
    "userpresence.xboxlive.com",
    `/users/xuid(${access.externalId})?level=all`,
    access.authorization ?? "",
  );
  return (devices ?? [])
    .flatMap((device) => device.titles ?? [])
    .filter((title) => title.state === "Active" && title.placement !== "Background")
    .map((title) => String(title.id));
}

/** Fin de la connexion : jetons à chiffrer et profil Xbox */
export async function finishXboxLogin(code: string, request: XboxRequest, redirectUri: string) {
  const tokens = await microsoftTokens({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
    code_verifier: request.verifier,
  });
  if (!tokens.refreshToken) throw new Error("Microsoft : pas de jeton de renouvellement");
  const { xuid, authorization, expiresAt } = await authorize(tokens.accessToken);
  if (!xuid) throw new XboxLinkError("no_profile");
  const { profileUsers } = await api<{
    profileUsers: { settings: { id: string; value: string }[] }[];
  }>(
    "profile.xboxlive.com",
    "/users/me/profile/settings?settings=Gamertag,GameDisplayPicRaw",
    authorization,
  ).catch(() => ({ profileUsers: [] }));
  const setting = (id: string) =>
    profileUsers[0]?.settings.find((item) => item.id === id)?.value ?? null;
  const picture = setting("GameDisplayPicRaw");
  return {
    credentials: {
      refreshToken: tokens.refreshToken,
      authorization,
      expiresAt,
    } satisfies XboxCredentials,
    profile: {
      externalId: xuid,
      displayName: setting("Gamertag"),
      avatarUrl: picture?.startsWith("https://") ? picture : null,
      profileUrl: null,
    },
  };
}

export async function renewXbox(current: XboxCredentials): Promise<XboxCredentials> {
  const tokens = await microsoftTokens({
    grant_type: "refresh_token",
    refresh_token: current.refreshToken,
  });
  const { authorization, expiresAt } = await authorize(tokens.accessToken);
  // Microsoft renouvelle souvent, mais pas toujours, le jeton de renouvellement
  return { refreshToken: tokens.refreshToken ?? current.refreshToken, authorization, expiresAt };
}

interface Title {
  titleId: string;
  name: string;
  devices?: string[];
  productId?: string | null;
  displayImage?: string | null;
  titleHistory?: { lastTimePlayed?: string };
}

/** Minutes jouées par jeu. Tous ne les publient pas : absents du résultat. */
async function fetchMinutes(xuid: string, authorization: string, titleIds: string[]) {
  const minutes = new Map<string, number>();
  for (let i = 0; i < titleIds.length; i += 100) {
    const { statlistscollection } = await api<{
      statlistscollection?: { stats?: { name: string; titleid?: string; value?: string }[] }[];
    }>("userstats.xboxlive.com", "/batch", authorization, {
      arrangebyfield: "xuid",
      xuids: [xuid],
      stats: titleIds.slice(i, i + 100).map((titleId) => ({ name: "MinutesPlayed", titleId })),
    });
    for (const stat of (statlistscollection ?? []).flatMap((list) => list.stats ?? [])) {
      const value = Number(stat.value);
      if (stat.titleid && stat.value && Number.isFinite(value)) {
        minutes.set(String(stat.titleid), Math.round(value));
      }
    }
  }
  return minutes;
}

/** Date Xbox ; l'an 1 signifie « jamais » */
const date = (value?: string) => {
  const parsed = value ? new Date(value) : null;
  return parsed && parsed.getTime() > 0 ? parsed : null;
};

interface XboxAchievement {
  id: string;
  name: string;
  description?: string;
  lockedDescription?: string;
  isSecret?: boolean;
  progressState?: string;
  progression?: { timeUnlocked?: string };
  mediaAssets?: { type: string; url: string }[];
  rarity?: { currentPercentage?: number };
  rewards?: { type: string; value: string }[];
}

export const xbox: PlatformConnector = {
  platform: "xbox",
  configured: xboxConfigured,
  // Xbox Live accorde environ 300 lectures par joueur et par tranche de 5 minutes
  achievementBatch: { size: 100, pauseSeconds: 300 },

  async fetchLibrary({ externalId, authorization = "" }): Promise<PlatformGame[] | null> {
    const { titles } = await api<{ titles?: Title[] }>(
      "titlehub.xboxlive.com",
      `/users/xuid(${externalId})/titles/titlehistory/decoration/image,scid,productId`,
      authorization,
    );
    // Jeux PC d'autres magasins repérés par la Game Bar : ils viennent déjà de Steam
    const games = (titles ?? []).filter((title) =>
      title.devices?.some((device) => device !== "Win32"),
    );
    const minutes = await fetchMinutes(
      externalId,
      authorization,
      games.map((title) => title.titleId),
    );
    return games.map((title) => ({
      externalId: title.titleId,
      name: title.name,
      storeId: title.productId,
      coverUrl: title.displayImage?.replace(/^http:/, "https:"),
      devices: title.devices,
      playtimeMinutes: minutes.get(title.titleId) ?? 0,
      recentMinutes: 0,
      lastPlayedAt: date(title.titleHistory?.lastTimePlayed),
      // La Xbox 360 utilise un ancien format, sans dates fiables ni rareté
      achievements: title.devices?.some((device) => device !== "Xbox360"),
    }));
  },

  async fetchAchievements({ externalId, authorization = "" }, titleId) {
    const all: XboxAchievement[] = [];
    let next: string | null = null;
    do {
      const query = new URLSearchParams({ titleId, maxItems: "1000" });
      if (next) query.set("continuationToken", next);
      const page: {
        achievements?: XboxAchievement[];
        pagingInfo?: { continuationToken?: string | null };
      } = await api(
        "achievements.xboxlive.com",
        `/users/xuid(${externalId})/achievements?${query}`,
        authorization,
      );
      all.push(...(page.achievements ?? []));
      next = page.pagingInfo?.continuationToken ?? null;
    } while (next && all.length < 5000);
    return {
      // Une seule requête donne la liste et l'avancement
      definitions: all.map((item) => ({
        key: item.id,
        name: item.name,
        description: item.lockedDescription || item.description || null,
        iconUrl: item.mediaAssets?.find((asset) => asset.type === "Icon")?.url ?? null,
        hidden: item.isSecret ?? false,
        rarity: item.rarity?.currentPercentage ?? null,
        points: Number(item.rewards?.find((reward) => reward.type === "Gamerscore")?.value) || null,
      })),
      unlocked: all
        .filter((item) => item.progressState === "Achieved")
        .map((item) => ({ key: item.id, at: date(item.progression?.timeUnlocked) })),
    };
  },
};
