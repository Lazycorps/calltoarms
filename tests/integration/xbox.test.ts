import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { achievement, platformAccount, playActivity } from "../../server/database/schema";
import type { XboxCredentials } from "../../server/platforms/xbox";
import { db, sqlClient } from "../../server/utils/drizzle";
import { seal, unseal } from "../../server/utils/secretBox";
import { syncAchievements } from "../../server/utils/services/achievementService";
import { getLibrary } from "../../server/utils/services/libraryService";
import * as platforms from "../../server/utils/services/platformService";
import { pollXboxPresence } from "../../server/utils/services/presenceService";
import { getOwnPresence } from "../../server/utils/services/visibilityService";
import { createUser, prepareDatabase } from "./setup";

let refused = false;
/** Titres ouverts en ce moment, et leur emplacement à l'écran */
let active: [id: string, placement: string][] = [];
let renewals = 0;
const fetchMock = vi.fn(async (input: string, init?: RequestInit) => {
  const { hostname } = new URL(input);
  if (hostname === "login.microsoftonline.com") {
    if (refused) return Response.json({ error: "invalid_grant" }, { status: 400 });
    renewals++;
    return Response.json({ access_token: "a", refresh_token: `r${renewals}` });
  }
  if (hostname.includes(".auth.")) {
    return Response.json({
      Token: "t",
      NotAfter: new Date(Date.now() + 3_600_000).toISOString(),
      DisplayClaims: { xui: [{ uhs: "h", xid: "42" }] },
    });
  }
  expect(new Headers(init?.headers).get("authorization")).toBe("XBL3.0 x=h;t");
  if (hostname.startsWith("userpresence")) {
    expect(new Headers(init?.headers).get("x-xbl-contract-version")).toBe("3");
    const titles = active.map(([id, placement]) => ({ id, placement, state: "Active" }));
    return Response.json(titles.length ? { devices: [{ titles }] } : { state: "Offline" });
  }
  if (hostname.startsWith("titlehub")) {
    const titleHistory = { lastTimePlayed: "2026-12-01T20:00:00Z" };
    return Response.json({
      titles: [
        { titleId: "1", name: "Halo", devices: ["XboxOne"], titleHistory },
        { titleId: "2", name: "Vieux jeu", devices: ["Xbox360"], titleHistory },
        { titleId: "3", name: "Jeu Steam", devices: ["Win32"], titleHistory },
      ],
    });
  }
  if (hostname.startsWith("userstats")) {
    return Response.json({
      statlistscollection: [{ stats: [{ name: "MinutesPlayed", titleid: "1", value: "125" }] }],
    });
  }
  // Comme Microsoft : la rareté n'est donnée qu'en version 4
  const v4 = new Headers(init?.headers).get("x-xbl-contract-version") === "4";
  const rarity = v4 ? { currentPercentage: 17.2 } : undefined;
  return Response.json({
    achievements: [
      {
        id: "1",
        name: "Début",
        rarity,
        progressState: "Achieved",
        progression: { timeUnlocked: "2026-12-01T21:00:00Z" },
      },
      {
        id: "2",
        name: "Fin",
        progressState: "NotStarted",
        progression: { timeUnlocked: "0001-01-01T00:00:00Z" },
      },
    ],
  });
});

let alice: string;
const expired: XboxCredentials = { refreshToken: "r0", authorization: "vieux", expiresAt: 0 };
beforeEach(async () => {
  await prepareDatabase();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("PLATFORM_TOKEN_KEY", Buffer.alloc(32, 1).toString("base64"));
  vi.stubEnv("MICROSOFT_CLIENT_ID", "x");
  vi.stubEnv("MICROSOFT_CLIENT_SECRET", "x");
  refused = false;
  active = [];
  renewals = 0;
  alice = await createUser("alice");
  const profile = { externalId: "42", displayName: "Max", avatarUrl: null, profileUrl: null };
  await platforms.linkAccount(alice, "xbox", profile, { credentials: expired });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
afterAll(async () => await sqlClient.end());

const stored = async () => (await db.select().from(platformAccount))[0]!;

it("renouvelle l'autorisation une seule fois, puis lit jeux et succès", async () => {
  await Promise.all([1, 2, 3].map(() => platforms.getAccess(alice, "xbox")));
  expect(renewals).toBe(1);
  const { credentials } = await stored();
  expect(credentials).not.toContain("r1");
  expect(unseal<XboxCredentials>(credentials!, `${alice}:xbox`)?.refreshToken).toBe("r1");

  await platforms.syncLibrary(alice, "xbox");
  await syncAchievements(alice, "xbox");
  const library = await getLibrary(alice);
  expect(library.map((entry) => [entry.name, entry.playtimeMinutes, entry.achievements])).toEqual([
    ["Halo", 125, { unlocked: 1, total: 2 }],
    ["Vieux jeu", 0, null],
  ]);
  const [first] = await db.select().from(achievement).where(eq(achievement.key, "1"));
  expect(first!.rarity).toBeCloseTo(17.2);
});
it("autorisation révoquée : demande de reconnexion, données intactes", async () => {
  await platforms.syncLibrary(alice, "xbox");
  await db
    .update(platformAccount)
    .set({ credentials: seal({ ...expired, refreshToken: "r1" }, `${alice}:xbox`) });
  refused = true;
  await platforms.syncLibrary(alice, "xbox");
  expect((await stored()).syncStatus).toBe("reconnect");
  expect(await getLibrary(alice)).toHaveLength(2);
  // Plus aucun appel tant que le joueur ne s'est pas reconnecté
  fetchMock.mockClear();
  await platforms.syncLibrary(alice, "xbox");
  expect(fetchMock).not.toHaveBeenCalled();
});
it("montre le vrai jeu Xbox en cours, ni l'accueil ni un jeu PC d'un autre magasin", async () => {
  await platforms.syncLibrary(alice, "xbox");
  const poll = async () => {
    await pollXboxPresence(alice);
    return (await getOwnPresence(alice))?.game?.name ?? null;
  };
  expect(await poll()).toBeNull();
  // 3 : jeu Win32, déjà suivi par Steam ; 750323071 : accueil de la console
  active = [
    ["750323071", "Full"],
    ["3", "Full"],
  ];
  expect(await poll()).toBeNull();
  active = [
    ["2", "Background"],
    ["750323071", "Snapped"],
    ["1", "Full"],
  ];
  expect(await poll()).toBe("Halo");
  // Pas encore l'heure : aucun appel
  fetchMock.mockClear();
  expect(await pollXboxPresence()).toBe(0);
  expect(fetchMock).not.toHaveBeenCalled();
  active = [];
  expect(await poll()).toBeNull();
  expect(await db.select().from(playActivity)).toMatchObject([
    { source: "xbox", endedAt: expect.any(Date) },
  ]);
});
it("délier supprime l'autorisation, même en gardant les données", async () => {
  await platforms.unlinkPlatform(alice, "xbox", true);
  expect(await stored()).toMatchObject({ syncStatus: "unlinked", credentials: null });
});
