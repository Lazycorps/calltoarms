import { and, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  achievementSet,
  gameExternalId,
  platformAccount,
  playActivity,
  playtimeDay,
  user,
  userGame,
} from "../../server/database/schema";
import { db, sqlClient } from "../../server/utils/drizzle";
import * as achievements from "../../server/utils/services/achievementService";
import { blockPlayer } from "../../server/utils/services/friendService";
import { mergeGames } from "../../server/utils/services/gameService";
import { getJournal, getPlayDays } from "../../server/utils/services/journalService";
import * as library from "../../server/utils/services/libraryService";
import * as platforms from "../../server/utils/services/platformService";
import { exportUserData } from "../../server/utils/services/userService";
import { befriend, codeOf, createGame, createUser, prepareDatabase } from "./setup";

const profile = (externalId: string) => ({
  externalId,
  displayName: "Max",
  avatarUrl: null,
  profileUrl: null,
});
const A = "76561190000000001";
const B = "76561190000000002";

/** Steam simulé : bibliothèque et succès obtenus de chaque compte */
interface Account {
  games:
    | { appid: number; name: string; playtime_forever: number; rtime_last_played?: number }[]
    | null;
  unlocked: string[];
}
let accounts: Record<string, Account> = {};
let failWith: number | null = null;
let requests: string[] = [];
const fetchMock = vi.fn(async (input: URL | string) => {
  const url = new URL(input);
  requests.push(url.pathname);
  if (failWith) return new Response("{}", { status: failWith });
  const account = accounts[url.searchParams.get("steamid") ?? ""];
  if (url.pathname.includes("GetOwnedGames")) {
    return Response.json({
      response: account?.games ? { game_count: account.games.length, games: account.games } : {},
    });
  }
  if (url.pathname.includes("GetSchemaForGame")) {
    if (url.searchParams.get("appid") === "20") return Response.json({ game: {} });
    return Response.json({
      game: {
        availableGameStats: {
          achievements: [
            { name: "win", displayName: "Victoire", description: "Gagne", hidden: 0 },
            { name: "end", displayName: "La fin", hidden: 1 },
          ],
        },
      },
    });
  }
  if (url.pathname.includes("GetGlobalAchievement")) {
    return Response.json({
      achievementpercentages: { achievements: [{ name: "end", percent: "1.5" }] },
    });
  }
  return Response.json({
    playerstats: {
      achievements: ["win", "end"].map((apiname) => ({
        apiname,
        achieved: account?.unlocked.includes(apiname) ? 1 : 0,
        unlocktime: account?.unlocked.includes(apiname) ? 1_700_000_000 : 0,
      })),
    },
  });
});

let alice: string;
let bob: string;
const sync = async (id: string) => {
  await platforms.syncLibrary(id, "steam");
  await achievements.syncAchievements(id, "steam");
};
const names = async (id: string) =>
  (await library.getLibrary(id)).map((entry) => entry.name).sort();
const status = async (id: string) => (await platforms.listPlatformAccounts(id))[0]?.syncStatus;

beforeEach(async () => {
  await prepareDatabase();
  vi.stubGlobal("fetch", fetchMock);
  failWith = null;
  requests = [];
  const games = [
    { appid: 10, name: "Jeu 10", playtime_forever: 90 },
    { appid: 20, name: "Jeu 20", playtime_forever: 5 },
  ];
  accounts = { [A]: { games, unlocked: ["win"] }, [B]: { games, unlocked: ["win", "end"] } };
  alice = await createUser("alice");
  bob = await createUser("bob");
  await platforms.linkAccount(alice, "steam", profile(A));
  await sync(alice);
});
afterEach(() => vi.unstubAllGlobals());
afterAll(async () => await sqlClient.end());

describe("conservation des données", () => {
  it("un jeu retiré, une réponse vide, privée ou en panne n'effacent rien", async () => {
    accounts[A]!.games = [{ appid: 10, name: "Jeu 10", playtime_forever: 120 }];
    await sync(alice);
    const [first, second] = await library.getLibrary(alice);
    expect(first).toMatchObject({ name: "Jeu 10", playtimeMinutes: 120 });
    expect(second).toMatchObject({ name: "Jeu 20", copies: [{ missing: true }] });

    accounts[A]!.games = [];
    await sync(alice);
    expect((await library.getLibrary(alice))[0]!.copies[0]!.missing).toBe(false);
    accounts[A]!.games = null;
    await sync(alice);
    expect(await names(alice)).toEqual(["Jeu 10", "Jeu 20"]);
    failWith = 429;
    await sync(alice);
    expect(await status(alice)).toBe("error");
    expect((await library.getLibrary(alice))[0]!.achievements).toEqual({ unlocked: 1, total: 2 });
  });
  it("délier en gardant fige tout, relier reprend sans perte ni doublon", async () => {
    await platforms.unlinkPlatform(alice, "steam", true);
    expect(await status(alice)).toBe("unlinked");
    requests = [];
    await sync(alice);
    expect(requests).toEqual([]);
    expect(await names(alice)).toEqual(["Jeu 10", "Jeu 20"]);
    expect((await library.getLibrary(alice))[0]!.achievements?.unlocked).toBe(1);
    // Un autre compte Steam ne se mélange pas aux données gardées
    expect(await codeOf(platforms.linkAccount(alice, "steam", profile(B)))).toBe(
      "platform_other_account",
    );
    await platforms.linkAccount(alice, "steam", profile(A));
    await sync(alice);
    expect(await status(alice)).toBe("ok");
    expect(await names(alice)).toEqual(["Jeu 10", "Jeu 20"]);
  });
  it("délier en effaçant ne touche ni aux ajouts manuels ni aux autres plateformes", async () => {
    const gameId = await createGame("Zelda");
    const [owned] = await library.getLibrary(alice);
    await library.addManualGame(alice, { gameId, platform: "nintendo", playtimeMinutes: 60 });
    await db
      .insert(userGame)
      .values({ userId: alice, gameId: owned!.id, platform: "xbox", playtimeMinutes: 7 });
    await db.insert(playActivity).values([
      { userId: alice, gameId, source: "steam" },
      { userId: alice, gameId, source: "xbox" },
    ]);
    await platforms.unlinkPlatform(alice, "steam", false);
    const left = await library.getLibrary(alice);
    expect(left.map((entry) => [entry.name, entry.playtimeMinutes])).toEqual([
      ["Zelda", 60],
      ["Jeu 10", 7],
    ]);
    expect(left[1]!.achievements).toBeNull();
    expect((await db.select().from(playActivity)).map((row) => row.source)).toEqual(["xbox"]);
    expect(await platforms.listPlatformAccounts(alice)).toEqual([]);
  });
  it("un compte délié peut servir à un autre joueur, sans lui donner les données gardées", async () => {
    expect(await codeOf(platforms.linkAccount(bob, "steam", profile(A)))).toBe(
      "platform_already_linked",
    );
    await platforms.unlinkPlatform(alice, "steam", true);
    await platforms.linkAccount(bob, "steam", profile(A));
    expect(await library.getLibrary(bob)).toEqual([]);
    expect(await names(alice)).toHaveLength(2);
    expect(await codeOf(platforms.linkAccount(alice, "steam", profile(A)))).toBe(
      "platform_already_linked",
    );
  });
});

describe("ajout manuel", () => {
  it("se corrige, se retire et survit à une synchronisation", async () => {
    const [synced] = await library.getLibrary(alice);
    expect(
      await codeOf(
        library.addManualGame(alice, { gameId: synced!.id, platform: "steam", playtimeMinutes: 1 }),
      ),
    ).toBe("game_already_synced");

    await platforms.linkAccount(bob, "steam", profile(B));
    const manual = { gameId: synced!.id, platform: "steam" as const };
    await library.addManualGame(bob, { ...manual, playtimeMinutes: 10 });
    await library.addManualGame(bob, { ...manual, playtimeMinutes: 500 });
    await sync(bob);
    // Le temps saisi n'est jamais réduit, et le jeu n'apparaît qu'une fois
    expect((await library.getLibrary(bob))[0]).toMatchObject({
      playtimeMinutes: 500,
      copies: [{ manual: true }],
    });
    await library.removeManualGame(bob, synced!.id, "steam");
    expect(await codeOf(library.removeManualGame(alice, synced!.id, "steam"))).toBe("not_found");
  });
});

describe("succès", () => {
  it("ne relit que les jeux auxquels le joueur a rejoué", async () => {
    requests = [];
    await sync(alice);
    expect(requests.filter((path) => path.includes("Achievements"))).toEqual([]);
    accounts[A]!.games![0]!.playtime_forever = 95;
    accounts[A]!.unlocked = ["win", "end"];
    await sync(alice);
    // Une seule lecture : liste déjà connue, jeu 20 connu sans succès
    expect(requests.filter((path) => path.includes("ISteamUserStats"))).toHaveLength(1);
    expect((await library.getLibrary(alice))[0]!.achievements).toEqual({ unlocked: 2, total: 2 });
  });
  it("reprend après une saturation", async () => {
    await platforms.linkAccount(bob, "steam", profile(B));
    await platforms.syncLibrary(bob, "steam");
    failWith = 429;
    expect(await achievements.syncAchievements(bob, "steam")).toBe(0);
    failWith = null;
    expect(await achievements.syncAchievements(bob, "steam")).toBe(1);
    expect((await library.getLibrary(bob))[0]!.achievements?.unlocked).toBe(2);
  });
  it("se comparent entre amis, sans dévoiler les secrets", async () => {
    await befriend(alice, bob);
    await platforms.linkAccount(bob, "steam", profile(B));
    await sync(bob);
    const [shared] = await library.getLibrary(alice);
    const [set] = await achievements.getGameAchievements(alice, shared!.id, bob);
    expect(set).toMatchObject({
      platform: "steam",
      mine: { unlocked: 1, total: 2 },
      friend: { unlocked: 2, total: 2 },
    });
    expect(set!.achievements.map(({ name, friendUnlocked }) => [name, friendUnlocked])).toEqual([
      ["Victoire", true],
      [null, true],
    ]);
    const compared = await library.compareLibraries(alice, "bob");
    expect(compared.games).toHaveLength(2);
    expect(compared.theirs).toMatchObject({ unlocked: 2, completed: 1 });
    const seen = await library.getLibraryStats(bob, false, await library.getLibrary(bob));
    expect(seen.rarest.map((item) => item.name)).not.toContain("La fin");
    const own = await library.getLibraryStats(bob, true, await library.getLibrary(bob));
    expect(own.rarest[0]).toMatchObject({ name: "La fin", rarity: 1.5 });
  });
  it("restent invisibles sans amitié, bibliothèque masquée ou blocage", async () => {
    expect(await codeOf(library.compareLibraries(alice, "bob"))).toBe("library_hidden");
    await befriend(alice, bob);
    expect(await codeOf(library.compareLibraries(alice, "bob"))).toBe("ok");
    await db.update(user).set({ libraryVisibility: "nobody" }).where(eq(user.id, bob));
    expect(await codeOf(library.compareLibraries(alice, "bob"))).toBe("library_hidden");
    await db.update(user).set({ libraryVisibility: "friends" }).where(eq(user.id, bob));
    await blockPlayer(bob, alice);
    expect(await codeOf(library.compareLibraries(alice, "bob"))).toBe("player_not_found");
  });
});

describe("espace bibliothèque", () => {
  const owner = (id: string) => ({ id, timezone: "Europe/Paris" });
  const history = async () =>
    (await db.select().from(playtimeDay)).map((row) => [row.day, row.minutes]);
  /** Alice a joué `minutes` de plus au jeu 10, pour la dernière fois à `last` */
  const play = async (minutes: number, last: Date, lastSyncAt: Date) => {
    await db.update(platformAccount).set({ lastSyncAt }).where(eq(platformAccount.userId, alice));
    const played = accounts[A]!.games![0]!;
    played.playtime_forever += minutes;
    played.rtime_last_played = last.getTime() / 1000;
    await sync(alice);
  };
  const HOUR = 3_600_000;

  it("note le temps ajouté au jour de la partie, dans le fuseau du joueur", async () => {
    await db.update(user).set({ timezone: "Europe/Paris" }).where(eq(user.id, alice));
    // La première lecture donne un total, pas un historique
    expect(await history()).toEqual([]);
    const yesterday = new Date(Date.now() - 24 * HOUR).toISOString().slice(0, 10);
    const today = new Date().toISOString().slice(0, 10);
    // 23 h 30 UTC : déjà le lendemain à Paris
    const last = new Date(`${yesterday}T23:30:00Z`);
    await play(90, last, new Date(last.getTime() - HOUR));
    await play(30, last, new Date(last.getTime() - HOUR));
    expect(await history()).toEqual([[today, 120]]);
    expect((await getPlayDays(owner(alice), 30)).reduce((sum, day) => sum + day.minutes, 0)).toBe(
      120,
    );
  });
  it("n'invente rien après une longue absence ou un bond impossible", async () => {
    await play(600, new Date(), new Date(Date.now() - 10 * 24 * HOUR));
    await play(5000, new Date(), new Date(Date.now() - HOUR));
    expect(await history()).toEqual([]);
    expect((await library.getLibrary(alice))[0]!.playtimeMinutes).toBe(5690);
  });
  it("réunit temps et succès par jour, sans nommer les secrets aux amis", async () => {
    accounts[A]!.unlocked = ["win", "end"];
    await play(45, new Date("2023-11-14T22:00:00Z"), new Date(Date.now() - HOUR));
    const own = await getJournal(owner(alice), true, null);
    expect(own.before).toBeNull();
    expect(own.entries).toHaveLength(2);
    expect(own.entries[0]).toMatchObject({ minutes: 45, unlocked: 0, completed: false });
    // 14 novembre 2023, 22 h 13 UTC
    expect(own.entries[1]).toMatchObject({
      day: "2023-11-14",
      minutes: 0,
      unlocked: 2,
      completed: true,
    });
    expect(own.entries[1]!.achievements.map((item) => item.name)).toEqual(["La fin", "Victoire"]);
    const seen = await getJournal(owner(alice), false, null);
    expect(seen.entries[1]).toMatchObject({ unlocked: 2 });
    expect(seen.entries[1]!.achievements.map((item) => item.name)).toEqual(["Victoire"]);
    const older = await getJournal(owner(alice), true, own.entries[0]!.day);
    expect(older.entries.map((entry) => entry.day)).toEqual(["2023-11-14"]);
  });
  it("s'ouvre aux amis, pas aux autres", async () => {
    expect(await codeOf(library.getLibraryHub(bob, "alice"))).toBe("library_hidden");
    await befriend(alice, bob);
    const hub = await library.getLibraryHub(bob, "alice");
    expect(hub).toMatchObject({ isSelf: false, stats: { games: 2, unlocked: 1 } });
    expect(hub.days).toHaveLength(30);
    await db.update(user).set({ libraryVisibility: "nobody" }).where(eq(user.id, alice));
    expect(await codeOf(library.getLibraryHub(bob, "alice"))).toBe("library_hidden");
    expect(await codeOf(library.getLibraryHub(alice, "alice"))).toBe("ok");
  });
  it("un jeu se marque terminé sans avoir tous ses succès", async () => {
    const last = new Date("2024-03-10T20:00:00Z");
    await play(10, last, new Date(Date.now() - HOUR));
    const [first, second] = await library.getLibrary(alice);
    await library.setFinished(alice, first!.id, true);
    await library.setFinished(alice, first!.id, true);
    const seen = async () => (await library.getLibraryHub(alice, "alice")).stats;
    expect(await seen()).toMatchObject({ finished: 1, completed: 0 });
    // Daté du dernier succès (14 novembre 2023), pas de la dernière partie
    const { entries } = await getJournal(owner(alice), true, null);
    expect(entries.find((entry) => entry.finished)?.day).toBe("2023-11-14");
    expect((await library.getLibrary(alice))[0]).toMatchObject({
      finishedAt: "2023-11-14T22:13:20.000Z",
      completedAt: null,
    });
    // Aucun succès sur ce jeu : date de la dernière partie
    accounts[A]!.games![1]!.rtime_last_played = last.getTime() / 1000;
    await sync(alice);
    await library.setFinished(alice, second!.id, true);
    expect((await library.getLibrary(alice))[1]!.finishedAt).toBe(last.toISOString());
    await library.setFinished(alice, second!.id, false);
    accounts[A]!.unlocked = ["win", "end"];
    await play(5, last, new Date(Date.now() - HOUR));
    expect((await library.getLibrary(alice))[0]!.completedAt).toBe("2023-11-14T22:13:20.000Z");

    const target = await createGame("Vrai jeu");
    await mergeGames(first!.id, target);
    // Survit à une synchronisation et à une déliaison qui garde les données
    await sync(alice);
    await platforms.unlinkPlatform(alice, "steam", true);
    expect((await library.getLibrary(alice)).find((entry) => entry.finishedAt)?.id).toBe(target);
    await library.setFinished(alice, target, false);
    expect(await seen()).toMatchObject({ finished: 1, completed: 1 });

    await library.setFinished(alice, second!.id, true);
    await platforms.unlinkPlatform(alice, "steam", false);
    expect((await getJournal(owner(alice), true, null)).entries).toEqual([]);
    expect(await codeOf(library.setFinished(alice, second!.id, true))).toBe("game_not_in_library");
  });
  it("suit une fusion de fiches et disparaît quand le joueur efface ses données", async () => {
    await play(60, new Date(), new Date(Date.now() - HOUR));
    const [entry] = await library.getLibrary(alice);
    const target = await createGame("Vrai jeu");
    await mergeGames(entry!.id, target);
    expect(await db.select().from(playtimeDay)).toMatchObject([{ gameId: target, minutes: 60 }]);
    await platforms.unlinkPlatform(alice, "steam", true);
    expect(await history()).toHaveLength(1);
    await platforms.unlinkPlatform(alice, "steam", false);
    expect(await history()).toEqual([]);
  });
});

it("une fusion de fiches garde jeux, ajouts manuels et succès", async () => {
  const target = await createGame("Vrai jeu");
  const [from] = await library.getLibrary(alice);
  await library.addManualGame(alice, { gameId: target, platform: "steam", playtimeMinutes: 10 });
  await mergeGames(from!.id, target);
  const entry = (await library.getLibrary(alice)).find((item) => item.id === target);
  expect(entry).toMatchObject({
    playtimeMinutes: 100,
    copies: [{ manual: true }],
    achievements: { unlocked: 1, total: 2 },
  });
  const [set] = await db.select().from(achievementSet).where(eq(achievementSet.externalId, "10"));
  expect(set!.gameId).toBe(target);
  const mapped = await db
    .select()
    .from(gameExternalId)
    .where(and(eq(gameExternalId.externalId, "10"), eq(gameExternalId.gameId, target)));
  expect(mapped).toHaveLength(1);
});

it("l'export contient les succès, jamais les jetons", async () => {
  await db.update(platformAccount).set({ credentials: "secret-chiffré" });
  const [row] = await db.select().from(user).where(eq(user.id, alice));
  const data = await exportUserData(row!);
  expect(data.achievements).toEqual([
    expect.objectContaining({ game: "Jeu 10", achievement: "Victoire" }),
  ]);
  expect(JSON.stringify(data)).not.toContain("secret-chiffré");
});
