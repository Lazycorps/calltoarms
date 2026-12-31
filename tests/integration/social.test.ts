import { and, eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vite-plus/test";
import {
  call,
  game,
  gameTrend,
  notification,
  playActivity,
  user,
  userGame,
} from "../../server/database/schema";
import { runMigrations } from "../../server/utils/databaseMigrations";
import { consumeBudget } from "../../server/utils/apiBudget";
import { db, sqlClient } from "../../server/utils/drizzle";
import * as calls from "../../server/utils/services/callService";
import * as friends from "../../server/utils/services/friendService";
import { getLibrary } from "../../server/utils/services/libraryService";
import * as games from "../../server/utils/services/gameService";
import { isQuiet, localMinutes } from "../../server/utils/services/notificationService";
import { setAvailable } from "../../server/utils/services/presenceService";
import * as sessions from "../../server/utils/services/sessionService";
import * as users from "../../server/utils/services/userService";
import { findVisiblePlayer, getRelation } from "../../server/utils/services/visibilityService";
import { befriend, codeOf, createGame, createUser, prepareDatabase } from "./setup";

let alice: string, bob: string, carol: string, gameId: number;
beforeEach(async () => {
  await prepareDatabase();
  [alice, bob, carol] = [
    await createUser("alice"),
    await createUser("bob"),
    await createUser("carol"),
  ];
  gameId = await createGame("Helldivers 2", 4);
});
afterAll(async () => await sqlClient.end());

const callInput = (changes: Partial<calls.CreateCallInput> = {}): calls.CreateCallInput => ({
  gameId,
  message: null,
  slots: null,
  minutes: 60,
  audience: "all",
  recipientIds: [],
  ...changes,
});
const typesFor = async (userId: string) =>
  (await db.select().from(notification).where(eq(notification.userId, userId))).map(
    (row) => row.type,
  );
const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000);

describe("migrations", () => {
  it("deux démarrages simultanés ne s'appliquent qu'une fois", async () => {
    expect(
      await Promise.all([
        runMigrations(sqlClient, "server/database/migrations"),
        runMigrations(sqlClient, "server/database/migrations"),
      ]),
    ).toEqual([0, 0]);
  });
});

describe("amis et visibilité", () => {
  it("une demande croisée devient une amitié", async () => {
    expect(await friends.requestFriend(alice, { id: bob })).toBe("requested");
    expect(await getRelation(bob, alice)).toBe("incoming");
    expect(await friends.requestFriend(bob, { friendCode: "code-alice" })).toBe("accepted");
    expect(await getRelation(alice, bob)).toBe("friend");
  });
  it("le demandeur ne peut pas accepter à la place de l'autre", async () => {
    await friends.requestFriend(alice, { id: bob });
    expect(await codeOf(friends.acceptFriend(alice, bob))).toBe("not_found");
    expect(await codeOf(friends.acceptFriend(alice, alice))).toBe("not_found");
  });
  it("la présence n'est visible que des amis, selon le réglage", async () => {
    await befriend(alice, bob);
    await setAvailable(bob, { gameId, note: null, minutes: 60 });
    expect((await friends.listFriends(alice))[0]!.presence?.game?.name).toBe("Helldivers 2");
    await users.updateProfile(bob, { presenceVisibility: "nobody" });
    expect((await friends.listFriends(alice))[0]!.presence).toBeNull();
  });
  it("un blocage rend invisible dans les deux sens et retire des appels", async () => {
    await befriend(alice, bob);
    const callId = await calls.createCall(alice, callInput());
    const token = (await calls.getCall(alice, callId)).shareToken!;
    const sessionId = await sessions.createSession(alice, {
      gameId,
      title: null,
      description: null,
      durationMinutes: 60,
      maxPlayers: null,
      slots: [inHours(5)],
      inviteeIds: [bob],
    });
    await friends.blockPlayer(bob, alice);
    for (const [viewer, target] of [
      [alice, bob],
      [bob, alice],
    ] as const) {
      expect(await codeOf(findVisiblePlayer(viewer, { id: target }))).toBe("player_not_found");
    }
    expect(await friends.searchPlayers(alice, "bob")).toEqual([]);
    expect(await codeOf(friends.requestFriend(alice, { id: bob }))).toBe("player_not_found");
    expect(await calls.listActiveCalls(bob)).toEqual([]);
    expect(await codeOf(calls.getCall(bob, callId))).toBe("call_not_found");
    expect(await codeOf(calls.respondToCall(bob, { token }, "joining"))).toBe("call_not_found");
    expect(await codeOf(sessions.getPlannedSession(bob, sessionId))).toBe("session_not_found");
  });
  it("un joueur suspendu disparaît", async () => {
    await befriend(alice, bob);
    await db.update(user).set({ suspendedAt: new Date() }).where(eq(user.id, bob));
    expect(await friends.listFriends(alice)).toEqual([]);
    expect(await codeOf(findVisiblePlayer(alice, { username: "bob" }))).toBe("player_not_found");
    expect(await users.getSessionUser(bob, 0)).toBeNull();
  });
});

describe("appels", () => {
  it("fonctionne avec un jeu que personne ne possède", async () => {
    await befriend(alice, bob);
    const callId = await calls.createCall(alice, callInput());
    expect((await games.searchGames(alice, "helldivers"))[0]).toMatchObject({
      owned: false,
      friendsOwning: 0,
    });
    expect((await calls.getCall(bob, callId)).myResponse).toBe("pending");
    expect(await typesFor(bob)).toContain("call_received");
  });
  it("cible la sélection ou les possesseurs, uniquement parmi les amis", async () => {
    await befriend(alice, bob);
    expect(
      await codeOf(
        calls.createCall(alice, callInput({ audience: "selected", recipientIds: [carol] })),
      ),
    ).toBe("no_recipients");
    await befriend(alice, carol);
    await db.insert(userGame).values({ userId: carol, gameId, platform: "steam" });
    const id = await calls.createCall(alice, callInput({ audience: "owners" }));
    expect((await calls.getCall(alice, id)).players.map((player) => player.id)).toEqual([carol]);
  });
  it("ne donne la dernière place qu'à un seul joueur", async () => {
    await befriend(alice, bob);
    await befriend(alice, carol);
    const callId = await calls.createCall(alice, callInput({ slots: 1 }));
    const results = await Promise.all(
      [bob, carol].map((id) => codeOf(calls.respondToCall(id, { callId }, "joining"))),
    );
    expect(results.sort()).toEqual(["call_full", "ok"]);
    expect((await calls.getCall(alice, callId)).taken).toBe(1);
  });
  it("le lien permet à un inconnu de répondre, pas à deviner un appel", async () => {
    const callId = await calls.createCall(alice, callInput());
    expect(await codeOf(calls.respondToCall(carol, { callId }, "joining"))).toBe("call_not_found");
    const token = (await calls.getCall(alice, callId)).shareToken!;
    await calls.respondToCall(carol, { token }, "soon");
    expect((await calls.getCall(carol, callId)).shareToken).toBeNull();
    expect(await typesFor(alice)).toContain("call_response");
  });
  it("refuse les réponses après la fin", async () => {
    await befriend(alice, bob);
    const callId = await calls.createCall(alice, callInput());
    await db
      .update(call)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(call.id, callId));
    expect(await codeOf(calls.respondToCall(bob, { callId }, "joining"))).toBe("call_over");
    await calls.expireCalls();
    expect((await calls.getCall(bob, callId)).status).toBe("expired");
  });
  it("limite le nombre d'appels ouverts, même lancés ensemble", async () => {
    const results = await Promise.all(
      Array.from({ length: 5 }, () => codeOf(calls.createCall(alice, callInput()))),
    );
    expect(results.filter((result) => result === "ok")).toHaveLength(3);
  });
  it("une sourdine coupe la notification mais pas l'appel", async () => {
    await befriend(alice, bob);
    await friends.setMute(bob, { gameId }, true);
    await calls.createCall(alice, callInput());
    expect(await typesFor(bob)).not.toContain("call_received");
    expect(await calls.listActiveCalls(bob)).toHaveLength(1);
  });
});

describe("sessions", () => {
  const input = (slots: Date[], maxPlayers: number | null = null) => ({
    gameId,
    title: null,
    description: "Ligne 1\nLigne 2; suite, fin",
    durationMinutes: 90,
    maxPlayers,
    slots,
    inviteeIds: [bob, carol],
  });
  beforeEach(async () => {
    await befriend(alice, bob);
    await befriend(alice, carol);
  });
  it("vote, confirmation dans la limite des places, rappel unique", async () => {
    const id = await sessions.createSession(alice, input([inHours(0.4), inHours(30)], 2));
    const slot = (await sessions.getPlannedSession(bob, id)).slots[0]!;
    for (const player of [bob, carol]) {
      await sessions.voteForSlots(player, id, [{ slotId: slot.id, vote: "yes" }]);
    }
    expect((await sessions.getPlannedSession(alice, id)).slots[0]!.votes.yes).toBe(3);
    expect(await codeOf(sessions.confirmSlot(bob, id, slot.id))).toBe("session_not_found");
    await sessions.confirmSlot(alice, id, slot.id);
    const confirmed = await sessions.getPlannedSession(alice, id);
    expect(confirmed.participants.filter((player) => player.status === "going")).toHaveLength(2);
    await sessions.sendReminders();
    await sessions.sendReminders();
    const reminders = await db
      .select()
      .from(notification)
      .where(and(eq(notification.type, "session_reminder"), eq(notification.userId, alice)));
    expect(reminders).toHaveLength(1);
  });
  it("une seule date confirme tout de suite et refuse au-delà du maximum", async () => {
    const id = await sessions.createSession(alice, input([inHours(3)], 2));
    const results = await Promise.all(
      [bob, carol].map((player) => codeOf(sessions.answerSession(player, id, "going"))),
    );
    expect(results.sort()).toEqual(["ok", "session_full"]);
    expect(await sessions.listSessions(bob)).toHaveLength(1);
  });
  it("produit un calendrier valide", async () => {
    const id = await sessions.createSession(alice, input([inHours(3)]));
    const ics = sessions.toIcs(await sessions.getPlannedSession(alice, id));
    expect(ics).toMatch(/DTSTART:\d{8}T\d{6}Z\r\n/);
    expect(ics.replaceAll("\r\n ", "")).toContain(String.raw`Ligne 1\nLigne 2\; suite\, fin`);
    expect(ics.split("\r\n").every((line) => Buffer.byteLength(line) <= 75)).toBe(true);
  });
  it("refuse une date passée et un vote d'une autre session", async () => {
    expect(await codeOf(sessions.createSession(alice, input([inHours(-1)])))).toBe("slot_in_past");
    const a = await sessions.createSession(alice, input([inHours(3), inHours(4)]));
    const b = await sessions.createSession(alice, input([inHours(3), inHours(4)]));
    const foreign = (await sessions.getPlannedSession(alice, b)).slots[0]!.id;
    expect(await codeOf(sessions.voteForSlots(bob, a, [{ slotId: foreign, vote: "yes" }]))).toBe(
      "invalid_input",
    );
  });
});

describe("jeux", () => {
  it("jeux en commun : possédés par tous et jouables à ce nombre", async () => {
    await befriend(alice, bob);
    const duo = await createGame("Solo Game", 1);
    for (const userId of [alice, bob]) {
      await db.insert(userGame).values([
        { userId, gameId, platform: "steam", playtimeMinutes: 10 },
        { userId, gameId: duo, platform: "steam" },
      ]);
    }
    expect((await games.getCommonGames(alice, [bob])).map((game) => game.id)).toEqual([gameId]);
    expect(await codeOf(games.getCommonGames(alice, [carol]))).toBe("library_hidden");
  });
  it("fusionne une fiche provisoire en cumulant le temps de jeu", async () => {
    const from = await createGame("Provisoire");
    await db.insert(userGame).values([
      { userId: alice, gameId: from, platform: "steam", playtimeMinutes: 30 },
      { userId: alice, gameId, platform: "steam", playtimeMinutes: 12 },
    ]);
    await db.insert(playActivity).values({ userId: alice, gameId: from });
    await calls.createCall(alice, callInput({ gameId: from }));
    await games.mergeGames(from, gameId);
    expect((await getLibrary(alice)).map((entry) => entry.playtimeMinutes)).toEqual([42]);
    expect((await calls.listActiveCalls(alice))[0]!.game.id).toBe(gameId);
  });
  it("les suggestions partent des derniers appels", async () => {
    const other = await createGame("Autre");
    await calls.createCall(alice, callInput({ gameId: other }));
    await calls.createCall(alice, callInput());
    expect((await games.getSuggestions(alice)).recent.map((game) => game.id)).toEqual([
      gameId,
      other,
    ]);
    expect(await games.computeTrends()).toBe(2);
    expect(await games.computeTrends()).toBe(2);
    expect(await games.getTrending()).toHaveLength(2);
  });
  it("les tendances placent les jeux solo après les autres", async () => {
    const solo = await createGame("Solo");
    const multi = await createGame("Multi");
    await db.update(game).set({ multiplayer: false }).where(eq(game.id, solo));
    await db.update(game).set({ multiplayer: true }).where(eq(game.id, multi));
    await db.insert(gameTrend).values([
      { gameId: solo, rank: 1, score: 3 },
      { gameId: multi, rank: 2, score: 2 },
      { gameId, rank: 3, score: 1 },
    ]);
    const ids = (await games.getTrending()).map((item) => item.id);
    expect(ids).toEqual([multi, gameId, solo]);
    expect((await games.getTrending(2)).map((item) => item.id)).toEqual([multi, gameId]);
  });
});

describe("compte", () => {
  it("refuse un pseudo déjà pris, sans distinction de casse", async () => {
    expect(await codeOf(users.updateProfile(alice, { username: "BOB" }))).toBe("username_taken");
  });
  it("exporte sans secret puis efface tout", async () => {
    await befriend(alice, bob);
    await calls.createCall(alice, callInput());
    const current = (await users.getSessionUser(alice, 0))!;
    const data = await users.exportUserData(current);
    expect(data.calls).toHaveLength(1);
    expect(data.friendships).toHaveLength(1);
    await users.deleteUser(alice);
    expect(await users.getSessionUser(alice, 0)).toBeNull();
    expect(await friends.listFriends(bob)).toEqual([]);
    expect(await calls.listActiveCalls(bob)).toEqual([]);
  });
  it("respecte le quota d'appels, même en parallèle", async () => {
    const results = await Promise.all(Array.from({ length: 8 }, () => consumeBudget("test", 5)));
    expect(results.filter(Boolean)).toHaveLength(5);
  });
  it("heures calmes à cheval sur minuit, dans le fuseau du joueur", () => {
    const at = localMinutes(new Date("2027-01-15T22:30:00Z"), "Europe/Luxembourg");
    expect(at).toBe(23 * 60 + 30);
    expect(isQuiet(at, 1380, 480)).toBe(true);
    expect(isQuiet(600, 1380, 480)).toBe(false);
    expect(isQuiet(600, null, null)).toBe(false);
  });
});
