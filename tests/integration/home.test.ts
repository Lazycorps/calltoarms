import { afterAll, beforeEach, describe, expect, it } from "vite-plus/test";
import {
  achievement,
  achievementSet,
  finishedGame,
  playtimeDay,
  presence,
  user,
  userAchievement,
  userAchievementSet,
  userGame,
} from "../../server/database/schema";
import { db, sqlClient } from "../../server/utils/drizzle";
import { getGameAchievements } from "../../server/utils/services/achievementService";
import { getHomeActivity } from "../../server/utils/services/activityService";
import * as communities from "../../server/utils/services/communityService";
import { blockPlayer } from "../../server/utils/services/friendService";
import { getJournal } from "../../server/utils/services/journalService";
import { getGameFriends } from "../../server/utils/services/libraryService";
import { dayIn } from "../../shared/utils/time";
import { befriend, createGame, createUser, prepareDatabase } from "./setup";

const timezone = "Europe/Luxembourg";
const today = () => dayIn(new Date(), timezone);
let alice: string, bob: string, carol: string, hell: number, rock: number;
const home = (id: string) => getHomeActivity({ id, timezone });

/** Bob a joué 90 min à Helldivers aujourd'hui, avec un succès secret et un autre */
beforeEach(async () => {
  await prepareDatabase();
  alice = await createUser("alice");
  bob = await createUser("bob");
  carol = await createUser("carol");
  hell = await createGame("Helldivers 2", 4);
  rock = await createGame("Deep Rock Galactic", 4);
  await db.insert(userGame).values([
    {
      userId: bob,
      gameId: hell,
      platform: "steam",
      playtimeMinutes: 600,
      lastPlayedAt: new Date(),
    },
    { userId: bob, gameId: rock, platform: "steam", playtimeMinutes: 60 },
    { userId: alice, gameId: hell, platform: "steam", playtimeMinutes: 30 },
  ]);
  await db.insert(playtimeDay).values([
    { userId: bob, day: today(), gameId: hell, platform: "steam", minutes: 90 },
    { userId: bob, day: "2020-01-01", gameId: rock, platform: "steam", minutes: 500 },
  ]);
  const [set] = await db
    .insert(achievementSet)
    .values({ platform: "steam", externalId: "1", gameId: hell, total: 2 })
    .returning();
  const setId = set!.id;
  await db.insert(achievement).values([
    { setId, key: "win", position: 0, name: "Victoire" },
    { setId, key: "end", position: 1, name: "La fin", hidden: true },
  ]);
  await db.insert(userAchievementSet).values([
    { userId: bob, setId, unlocked: 1, mark: "1" },
    { userId: alice, setId, unlocked: 0, mark: "1" },
  ]);
  await db
    .insert(userAchievement)
    .values({ userId: bob, setId, key: "end", unlockedAt: new Date() });
});
afterAll(async () => await sqlClient.end());

describe("semaine des amis", () => {
  it("montre les jeux de la semaine, sans nommer un succès secret", async () => {
    await befriend(alice, bob);
    const { days, friends, plays } = await home(alice);
    expect(days).toHaveLength(7);
    expect(days.at(-1)).toBe(today());
    expect(friends).toHaveLength(1);
    expect(friends[0]).toMatchObject({ player: { id: bob }, minutes: 90, unlocked: 1 });
    expect(friends[0]!.days.map((games) => games.length)).toEqual([0, 0, 0, 0, 0, 0, 1]);
    expect(plays).toMatchObject([
      { game: { id: hell }, minutes: 90, unlocked: 1, achievement: null, mine: 30 },
    ]);
    expect(JSON.stringify({ friends, plays })).not.toContain("La fin");
  });
  it("signale un jeu terminé", async () => {
    await befriend(alice, bob);
    await db.insert(finishedGame).values({ userId: bob, gameId: rock });
    const { friends, plays } = await home(alice);
    expect(friends[0]!.finished.map((item) => item.id)).toEqual([rock]);
    expect(plays.find((play) => play.game.id === rock)).toMatchObject({
      finished: true,
      mine: null,
    });
  });
  it("reste vide sans amitié, bibliothèque masquée ou après un blocage", async () => {
    const isEmpty = async () => {
      const { friends, plays } = await home(alice);
      return !friends.length && !plays.length;
    };
    expect(await isEmpty()).toBe(true);
    await befriend(alice, bob);
    expect(await isEmpty()).toBe(false);
    await db.update(user).set({ libraryVisibility: "nobody" });
    expect(await isEmpty()).toBe(true);
    await db.update(user).set({ libraryVisibility: "friends" });
    await blockPlayer(bob, alice);
    expect(await isEmpty()).toBe(true);
  });
});

describe("vie des communautés", () => {
  const create = () =>
    communities.createCommunity(bob, {
      name: "Les Diplomates",
      description: null,
      visibility: "public",
      gameId: hell,
    });
  const play = (userId: string) =>
    db.insert(presence).values({
      userId,
      source: "steam",
      state: "playing",
      gameId: rock,
      expiresAt: new Date(Date.now() + 60_000),
    });

  it("annonce les arrivées aux seuls membres", async () => {
    const slug = await create();
    await communities.joinCommunity(carol, { slug });
    expect((await home(alice)).arrivals).toEqual([]);
    await communities.joinCommunity(alice, { slug });
    expect((await home(alice)).arrivals).toMatchObject([
      { community: { slug }, game: { id: hell }, players: [{ id: carol }] },
    ]);
    await blockPlayer(carol, alice);
    expect((await home(alice)).arrivals).toEqual([]);
  });
  it("ne montre que les présences acceptées", async () => {
    const slug = await create();
    await communities.joinCommunity(carol, { slug });
    await communities.joinCommunity(alice, { slug });
    await play(carol);
    expect((await home(alice)).playing).toEqual([]);
    await communities.saveMembership(carol, slug, { showPresence: true });
    expect((await home(alice)).playing).toMatchObject([
      { community: { slug }, game: { id: rock }, players: [{ id: carol }] },
    ]);
  });
});

describe("fiche d'un jeu", () => {
  it("donne la progression des amis qui montrent leur bibliothèque", async () => {
    expect(await getGameFriends(alice, hell)).toEqual([]);
    await befriend(alice, bob);
    expect(await getGameFriends(alice, hell)).toMatchObject([
      { id: bob, playtimeMinutes: 600, achievements: { unlocked: 1, total: 2 } },
    ]);
    const owners = async () =>
      (await getGameAchievements(alice, hell, null))[0]!.achievements.map((item) => [
        item.name,
        item.friends,
      ]);
    expect(await owners()).toEqual([
      ["Victoire", []],
      [null, [bob]],
    ]);
    await db.update(user).set({ libraryVisibility: "nobody" });
    expect(await getGameFriends(alice, hell)).toEqual([]);
    expect(await owners()).toEqual([
      ["Victoire", []],
      [null, []],
    ]);
  });
  it("limite le journal à ce jeu", async () => {
    const all = await getJournal({ id: bob, timezone }, true, null);
    const one = await getJournal({ id: bob, timezone }, true, null, hell);
    expect(all.entries.map((entry) => entry.game.id)).toEqual([hell, rock]);
    expect(one.entries).toMatchObject([{ game: { id: hell }, minutes: 90, unlocked: 1 }]);
  });
});
