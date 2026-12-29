import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { platformAccount, playActivity, userGame } from "../../server/database/schema";
import { db, sqlClient } from "../../server/utils/drizzle";
import * as platforms from "../../server/utils/services/platformService";
import { pollSteamPresence } from "../../server/utils/services/presenceService";
import { getOwnPresence } from "../../server/utils/services/visibilityService";
import { listUnmatchedGames } from "../../server/utils/services/gameService";
import { codeOf, createUser, prepareDatabase } from "./setup";

const STEAM_ID = "76561190000000001";
let playing: string | null = null;
let library: object = {};
let status = 200;
const fetchMock = vi.fn(async (input: URL) =>
  Response.json(
    input.pathname.includes("GetPlayerSummaries")
      ? {
          response: {
            players: input.searchParams
              .get("steamids")!
              .split(",")
              .map((steamid) => ({
                steamid,
                personaname: "Max",
                ...(playing ? { gameid: playing, gameextrainfo: `Jeu ${playing}` } : {}),
              })),
          },
        }
      : { response: library },
    { status },
  ),
);

const link = (userId: string, externalId: string) =>
  platforms.linkAccount(userId, "steam", {
    externalId,
    displayName: null,
    avatarUrl: null,
    profileUrl: null,
  });

let alice: string;
beforeEach(async () => {
  await prepareDatabase();
  vi.stubGlobal("fetch", fetchMock);
  playing = null;
  status = 200;
  library = {
    game_count: 2,
    games: [
      { appid: 10, name: "Jeu 10", playtime_forever: 90 },
      { appid: 20, name: "Jeu 20", playtime_forever: 5, rtime_last_played: 1_700_000_000 },
    ],
  };
  alice = await createUser("alice");
  await link(alice, STEAM_ID);
});
afterEach(() => vi.unstubAllGlobals());
afterAll(async () => await sqlClient.end());

const due = () => db.update(platformAccount).set({ nextPresenceAt: new Date(0) });
const account = async () => (await platforms.listPlatformAccounts(alice))[0]!;

describe("Steam", () => {
  it("importe la bibliothèque et la garde si le profil devient privé", async () => {
    await platforms.syncLibrary(alice, "steam");
    expect(await account()).toMatchObject({ games: 2, isPrivate: false, syncStatus: "ok" });
    library = {};
    await platforms.syncLibrary(alice, "steam");
    expect(await account()).toMatchObject({ games: 2, isPrivate: true });
  });
  it("ne compte que les jeux du joueur, et les joueurs du jeu", async () => {
    const bob = await createUser("bob");
    await link(bob, "76561190000000002");
    await platforms.syncLibrary(alice, "steam");
    library = { game_count: 1, games: [{ appid: 10, name: "Jeu 10", playtime_forever: 1 }] };
    await platforms.syncLibrary(bob, "steam");
    expect(await account()).toMatchObject({ games: 2 });
    expect((await platforms.listPlatformAccounts(bob))[0]).toMatchObject({ games: 1 });
    expect((await listUnmatchedGames()).map((g) => [g.name, g.players])).toEqual([
      ["Jeu 10", 2],
      ["Jeu 20", 1],
    ]);
  });
  it("suit le jeu lancé, changé puis quitté", async () => {
    playing = "10";
    await pollSteamPresence();
    const first = await getOwnPresence(alice);
    expect(first?.game?.name).toBe("Jeu 10");
    // Pas encore l'heure : aucun appel
    expect(await pollSteamPresence()).toBe(0);
    await due();
    await pollSteamPresence();
    expect((await getOwnPresence(alice))?.startedAt).toBe(first!.startedAt);
    playing = "20";
    await due();
    await pollSteamPresence();
    expect((await getOwnPresence(alice))?.game?.name).toBe("Jeu 20");
    playing = null;
    await due();
    await pollSteamPresence();
    expect(await getOwnPresence(alice)).toBeNull();
    const activity = await db.select().from(playActivity);
    expect(activity).toHaveLength(2);
    expect(activity.every((row) => row.endedAt)).toBe(true);
  });
  it("une saturation laisse l'échéance en place", async () => {
    status = 429;
    expect(await pollSteamPresence()).toBe(0);
    status = 200;
    expect(await pollSteamPresence()).toBe(1);
  });
  it("un compte Steam n'appartient qu'à un joueur, et délier efface tout", async () => {
    const bob = await createUser("bob");
    expect(await codeOf(link(bob, STEAM_ID))).toBe("platform_already_linked");
    await platforms.syncLibrary(alice, "steam");
    await platforms.unlinkPlatform(alice, "steam", false);
    expect(await db.select().from(userGame).where(eq(userGame.userId, alice))).toEqual([]);
    expect(await platforms.listPlatformAccounts(alice)).toEqual([]);
  });
});
