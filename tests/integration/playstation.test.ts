import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import {
  game,
  gameExternalId,
  notification,
  platformAccount,
  serviceAccount,
  user,
  userGame,
} from "../../server/database/schema";
import type { PsnCredentials } from "../../server/platforms/playstation";
import { db, sqlClient } from "../../server/utils/drizzle";
import { seal, unseal } from "../../server/utils/secretBox";
import { syncAchievements } from "../../server/utils/services/achievementService";
import { getLibrary, getLibraryHub } from "../../server/utils/services/libraryService";
import * as platforms from "../../server/utils/services/platformService";
import * as psn from "../../server/utils/services/psnAccountService";
import * as links from "../../server/utils/services/psnLinkService";
import { codeOf, createUser, prepareDatabase } from "./setup";

const CONTEXT = "service:playstation";
let about = "";
/** Même texte, lu par pseudo à l'autre adresse de Sony */
let aboutByName: string | undefined;
let hidden = false;
/** Dates de première et dernière partie du jeu */
let firstPlayed = "2026-01-01T20:00:00Z";
let lastPlayed = "2026-12-01T20:00:00Z";
/** Statut de renouvellement du jeton dédié */
let tokenStatus = 200;
let apiStatus = 200;
let renewals = 0;
const fetchMock = vi.fn(async (input: string) => {
  const path = new URL(input).pathname;
  if (path.startsWith("/igdb/")) {
    return Response.json(
      path === "/igdb/games"
        ? [{ id: 9, name: "Astro Bot", slug: "astro-bot", platforms: [{ id: 167, name: "PS5" }] }]
        : [],
    );
  }
  if (path.endsWith("/authorize")) {
    return new Response(null, { status: 302, headers: { location: "app://redirect/?code=c" } });
  }
  if (path.endsWith("/token")) {
    renewals++;
    if (tokenStatus !== 200) return Response.json({}, { status: tokenStatus });
    const refresh_token_expires_in = 60 * 86_400;
    const access_token = `a${renewals}`;
    return Response.json({ access_token, refresh_token: "r", refresh_token_expires_in });
  }
  if (apiStatus !== 200) return Response.json({}, { status: apiStatus });
  const name = /\/users\/([^/]+)\/profile2$/.exec(path)?.[1];
  if (name === "inconnu") return Response.json({}, { status: 404 });
  if (name)
    return Response.json({
      profile: { accountId: `id-${name}`, onlineId: name, aboutMe: aboutByName },
    });
  if (path.endsWith("/profiles")) return Response.json({ onlineId: "Kratos", aboutMe: about });
  if (path.includes("/gamelist/")) {
    if (hidden) return Response.json({}, { status: 403 });
    return Response.json({
      titles: [
        {
          titleId: "T1",
          name: "Astro Bot",
          category: "ps5_native_game",
          playDuration: "PT2H",
          firstPlayedDateTime: firstPlayed,
          lastPlayedDateTime: lastPlayed,
        },
      ],
    });
  }
  if (path.endsWith("/trophyTitles")) {
    return Response.json({
      trophyTitles: [
        {
          npServiceName: "trophy2",
          npCommunicationId: "N1",
          trophyTitleName: "Astro Bot",
          trophyTitlePlatform: "PS5",
        },
      ],
    });
  }
  return Response.json({
    trophies: [
      { trophyId: 1, trophyType: "gold", trophyName: "Un", earned: true },
      { trophyId: 2, trophyType: "bronze", trophyName: "Deux", earned: false },
    ],
  });
});

let alice: string;
let admin: string;
beforeEach(async () => {
  await prepareDatabase();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("PSN_MOCK_URL", "http://psn.test");
  vi.stubEnv("PLATFORM_TOKEN_KEY", Buffer.alloc(32, 1).toString("base64"));
  about = "";
  aboutByName = undefined;
  hidden = false;
  tokenStatus = 200;
  apiStatus = 200;
  renewals = 0;
  alice = await createUser("alice");
  admin = await createUser("admin");
  await db.update(user).set({ role: "admin" }).where(eq(user.id, admin));
  await psn.savePsnAccount(admin, "jeton-du-compte-dedie");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
afterAll(async () => await sqlClient.end());

const account = async () => (await db.select().from(platformAccount))[0];
const service = async () => (await db.select().from(serviceAccount))[0]!;
const status = async () => (await psn.getPsnAccount()).status;
async function link() {
  about = `Salut ${(await links.startPsnLink(alice, "Kratos")).code.toLowerCase()} !`;
  await links.verifyPsnLink(alice);
}
/** Oblige à renouveler le jeton d'accès au prochain appel */
const expireAccess = async () => {
  const current = unseal<PsnCredentials>((await service()).credentials!, CONTEXT)!;
  await db.update(serviceAccount).set({ credentials: seal({ ...current, expiresAt: 0 }, CONTEXT) });
};

it("relie le compte seulement si le code figure dans « À propos »", async () => {
  expect(await codeOf(links.startPsnLink(alice, "inconnu"))).toBe("psn_not_found");
  const { code } = await links.startPsnLink(alice, "Kratos");
  expect(code).toMatch(/^CTA-[2-9A-HJKMNP-Z]{4}$/);
  // Redemander le même pseudo garde le code déjà recopié
  expect((await links.startPsnLink(alice, "Kratos")).code).toBe(code);
  about = "Rien ici";
  expect(await codeOf(links.verifyPsnLink(alice))).toBe("psn_code_missing");
  expect(await account()).toBeUndefined();
  // Le code d'un autre joueur ne prouve rien
  about = (await links.startPsnLink(admin, "Kratos")).code;
  expect(await codeOf(links.verifyPsnLink(alice))).toBe("psn_code_missing");
  about = code;
  await links.verifyPsnLink(alice);
  expect(await account()).toMatchObject({ externalId: "id-Kratos", credentials: null });
  expect(await links.getPsnLink(alice)).toBeNull();
  expect(await codeOf(links.verifyPsnLink(alice))).toBe("psn_code_expired");
});

it("accepte le code lu à l'autre adresse de Sony, et précise l'essai", async () => {
  expect((await psn.tryPsnPlayer("Kratos")).about).toBe("empty");
  aboutByName = (await links.startPsnLink(alice, "Kratos")).code;
  expect((await psn.tryPsnPlayer("Kratos")).about).toBe("readable");
  await links.verifyPsnLink(alice);
  expect(await account()).toMatchObject({ externalId: "id-Kratos" });
});

it("lit jeux, durées et trophées ; un profil devenu privé ne perd rien", async () => {
  await link();
  await platforms.syncLibrary(alice, "playstation");
  await syncAchievements(alice, "playstation");
  const expected = { playtimeMinutes: 120, achievements: { unlocked: 1, total: 2 } };
  expect(await getLibrary(alice)).toMatchObject([expected]);
  hidden = true;
  await platforms.syncLibrary(alice, "playstation");
  const rows = await db.select().from(userGame).where(eq(userGame.playtimeMinutes, 120));
  expect(rows).toMatchObject([{ missingSince: null }]);
});

it("console apprise à la synchronisation : la fiche provisoire rejoint la vraie", async () => {
  await link();
  await platforms.syncLibrary(alice, "playstation");
  await db.update(gameExternalId).set({ devices: null });
  expect(await db.select().from(game)).toMatchObject([{ igdbId: null }]);
  vi.stubEnv("TWITCH_CLIENT_ID", "x");
  vi.stubEnv("TWITCH_CLIENT_SECRET", "x");
  vi.stubEnv("IGDB_API_URL", "http://igdb.test/igdb");
  await platforms.syncLibrary(alice, "playstation");
  expect(await db.select().from(game)).toMatchObject([{ igdbId: 9 }]);
  expect(await db.select().from(gameExternalId)).toMatchObject([{ devices: ["PS5"] }]);
  expect(await getLibrary(alice)).toMatchObject([{ name: "Astro Bot", playtimeMinutes: 120 }]);
});

it("deux dernières semaines : dit depuis quand le temps est mesuré, sans inventer", async () => {
  const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
  const read = async () => {
    await platforms.syncLibrary(alice, "playstation");
    const { recentMinutes, recentSince } = await getLibraryHub(alice, "alice");
    return { recentMinutes, measured: recentSince === null };
  };
  await link();
  firstPlayed = daysAgo(40);
  lastPlayed = daysAgo(1);
  expect(await read()).toEqual({ recentMinutes: 0, measured: false });
  // Commencé cette semaine : tout le temps de jeu est récent
  firstPlayed = daysAgo(3);
  expect(await read()).toEqual({ recentMinutes: 120, measured: true });
  // Compte relié depuis un mois : zéro veut dire zéro
  firstPlayed = daysAgo(40);
  await db.update(platformAccount).set({ createdAt: new Date(daysAgo(30)) });
  expect(await read()).toEqual({ recentMinutes: 0, measured: true });
});

it("ne renvoie jamais le jeton et le chiffre en base", async () => {
  expect(Object.keys(await psn.getPsnAccount()).sort()).toEqual([
    "displayName",
    "expiresAt",
    "status",
  ]);
  const { credentials } = await service();
  expect(credentials).not.toContain('"a1"');
  expect(JSON.stringify(unseal(credentials!, CONTEXT))).not.toContain("jeton-du-compte-dedie");
});

it("jeton dédié refusé : PlayStation s'arrête, le compte du joueur reste relié", async () => {
  await link();
  await platforms.syncLibrary(alice, "playstation");
  await expireAccess();
  // Panne de Sony : le jeton est gardé
  tokenStatus = 502;
  await platforms.syncLibrary(alice, "playstation");
  expect(await status()).toBe("ok");
  tokenStatus = 400;
  await platforms.syncLibrary(alice, "playstation");
  expect(await status()).toBe("refused");
  expect((await account())!.syncStatus).toBe("error");
  expect(await getLibrary(alice)).toHaveLength(1);
  expect(await platforms.listAvailablePlatforms()).not.toContain("playstation");

  await psn.warnPsnExpiry();
  await psn.warnPsnExpiry();
  expect(await db.select().from(notification)).toMatchObject([
    { userId: admin, type: "psn_expiring" },
  ]);
});

it("jeton d'accès rejeté avant l'heure : renouvelé au prochain appel", async () => {
  await link();
  apiStatus = 401;
  await platforms.syncLibrary(alice, "playstation");
  expect((await account())!.syncStatus).toBe("error");
  apiStatus = 200;
  const before = renewals;
  await Promise.all([psn.getPsnToken(), psn.getPsnToken(), psn.getPsnToken()]);
  // `expires_in` absent vaut une heure : un seul renouvellement suffit aux trois
  expect(renewals).toBe(before + 1);
  await platforms.syncLibrary(alice, "playstation");
  expect((await account())!.syncStatus).toBe("ok");
});

it("arrêt d'urgence : plus aucun appel, données gardées", async () => {
  await link();
  await platforms.syncLibrary(alice, "playstation");
  await psn.setPsnEnabled(admin, false);
  fetchMock.mockClear();
  await platforms.syncLibrary(alice, "playstation");
  expect(await codeOf(links.startPsnLink(alice, "Kratos"))).toBe("platform_busy");
  expect(fetchMock).not.toHaveBeenCalled();
  expect(await getLibrary(alice)).toHaveLength(1);
  await psn.setPsnEnabled(admin, true);
  expect(await status()).toBe("ok");
});
