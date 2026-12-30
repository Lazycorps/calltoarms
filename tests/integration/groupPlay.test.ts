import { and, eq } from "drizzle-orm";
import { afterAll, beforeEach, expect, it } from "vite-plus/test";
import { call, community, notification } from "../../server/database/schema";
import { db, sqlClient } from "../../server/utils/drizzle";
import * as calls from "../../server/utils/services/callService";
import * as communities from "../../server/utils/services/communityService";
import { blockPlayer } from "../../server/utils/services/friendService";
import * as sessions from "../../server/utils/services/sessionService";
import { deleteUser } from "../../server/utils/services/userService";
import { codeOf, createGame, createUser, prepareDatabase } from "./setup";

let alice: string, bob: string, carol: string, dave: string, gameId: number, slug: string;
const enter = async (userId: string) => {
  const [row] = await db.select().from(community).where(eq(community.slug, slug));
  await communities.joinCommunity(userId, { token: row!.inviteToken });
};
beforeEach(async () => {
  await prepareDatabase();
  [alice, bob, carol, dave] = [
    await createUser("alice"),
    await createUser("bob"),
    await createUser("carol"),
    await createUser("dave"),
  ];
  gameId = await createGame("Helldivers 2", 4);
  slug = await communities.createCommunity(alice, {
    name: "Escouade",
    description: null,
    visibility: "private",
    gameId: null,
  });
  await enter(bob);
  await enter(carol);
});
afterAll(async () => await sqlClient.end());

const callGroup = (host = alice, changes: Partial<calls.CreateCallInput> = {}) =>
  calls.createCall(host, {
    gameId,
    message: null,
    slots: null,
    minutes: 60,
    audience: "community",
    recipientIds: [],
    community: slug,
    ...changes,
  });
const plan = (hours: number[], host = alice) =>
  sessions.createSession(host, {
    gameId,
    title: null,
    description: null,
    durationMinutes: 60,
    maxPlayers: null,
    slots: hours.map((hour) => new Date(Date.now() + hour * 3_600_000)),
    inviteeIds: [],
    community: slug,
  });
const received = async (userId: string, type: "call_received" | "session_confirmed") =>
  (
    await db
      .select()
      .from(notification)
      .where(and(eq(notification.userId, userId), eq(notification.type, type)))
  ).length;

it("appelle tout le groupe sans amitié, et un non-membre ne le peut pas", async () => {
  const id = await callGroup(alice, { slots: 1 });
  expect(await calls.getCall(bob, id)).toMatchObject({
    community: { slug, name: "Escouade" },
    myResponse: "pending",
    // Seuls ceux qui ont répondu sont listés
    players: [],
  });
  expect(await codeOf(callGroup(dave))).toBe("community_not_found");
  expect(await codeOf(callGroup())).toBe("community_call_open");
  // Une seule place, deux réponses simultanées
  const codes = await Promise.all(
    [bob, carol].map((userId) => codeOf(calls.respondToCall(userId, { callId: id }, "joining"))),
  );
  expect(codes.map((code) => (code === "ok" ? "ok" : code)).sort()).toEqual(["call_full", "ok"]);
});

it("les joueurs bloqués ne reçoivent ni l'appel ni la session", async () => {
  await blockPlayer(bob, alice);
  const id = await callGroup();
  const planned = await plan([24]);
  expect(await codeOf(calls.getCall(bob, id))).toBe("call_not_found");
  expect(await codeOf(sessions.getPlannedSession(bob, planned))).toBe("session_not_found");
  expect(await codeOf(calls.getCall(carol, id))).toBe("ok");
});

it("le nom d'un groupe privé ne se montre pas à un invité par lien", async () => {
  const id = await callGroup();
  const token = (await calls.getCall(alice, id)).shareToken!;
  await calls.respondToCall(dave, { token }, "joining");
  expect((await calls.getCall(dave, id)).community).toBeNull();
});

it("notifications coupées : rien du groupe, sauf une session acceptée", async () => {
  await communities.saveMembership(bob, slug, { notify: "none" });
  await communities.saveMembership(carol, slug, { notify: "none" });
  await callGroup();
  expect(await received(bob, "call_received")).toBe(0);
  const id = await plan([24, 48]);
  const { slots } = await sessions.getPlannedSession(bob, id);
  await sessions.voteForSlots(bob, id, [{ slotId: slots[0]!.id, vote: "yes" }]);
  await sessions.confirmSlot(alice, id, slots[0]!.id);
  expect(await received(bob, "session_confirmed")).toBe(1);
  expect(await received(carol, "session_confirmed")).toBe(0);
});

it("un nouveau membre voit ce qui est en cours ; un exclu ne garde que ce qu'il a accepté", async () => {
  const id = await callGroup();
  const planned = await plan([24]);
  await enter(dave);
  expect((await calls.getCall(dave, id)).myResponse).toBe("pending");
  expect((await sessions.getPlannedSession(dave, planned)).myStatus).toBe("invited");

  await calls.respondToCall(dave, { callId: id }, "joining");
  await communities.removeMember(alice, slug, dave, true);
  expect((await calls.getCall(dave, id)).community).toBeNull();
  expect(await codeOf(sessions.getPlannedSession(dave, planned))).toBe("session_not_found");
});

it("un hôte exclu n'appelle plus le groupe, mais garde ceux qui viennent", async () => {
  const id = await callGroup(bob);
  await calls.respondToCall(carol, { callId: id }, "soon");
  await communities.removeMember(alice, slug, bob, false);
  expect(await codeOf(calls.getCall(alice, id))).toBe("call_not_found");
  expect((await calls.getCall(carol, id)).myResponse).toBe("soon");
  await enter(dave);
  expect(await codeOf(calls.getCall(dave, id))).toBe("call_not_found");
});

it("supprimer la communauté retire l'accès à ceux qui n'ont pas répondu", async () => {
  const id = await callGroup();
  await calls.respondToCall(bob, { callId: id }, "joining");
  await communities.deleteCommunity(alice, slug);
  expect(await codeOf(calls.getCall(bob, id))).toBe("ok");
  expect(await codeOf(calls.getCall(carol, id))).toBe("call_not_found");
  await deleteUser(alice);
  expect(await db.select().from(call)).toEqual([]);
});
