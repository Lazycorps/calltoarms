import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, expect, it } from "vite-plus/test";
import { auditLog, community, notification, report, user } from "../../server/database/schema";
import { db, sqlClient } from "../../server/utils/drizzle";
import * as calls from "../../server/utils/services/callService";
import * as chat from "../../server/utils/services/chatService";
import * as communities from "../../server/utils/services/communityService";
import * as moderation from "../../server/utils/services/moderationService";
import { markNotificationsRead } from "../../server/utils/services/notificationService";
import * as sessions from "../../server/utils/services/sessionService";
import { deleteUser, exportUserData, purgeOldData } from "../../server/utils/services/userService";
import type { ReportSubject } from "../../shared/utils/validation";
import { codeOf, createGame, createUser, prepareDatabase } from "./setup";

let admin: string, alice: string, bob: string, carol: string;
let slug: string, room: string, id: string, gameId: number, words: number;
beforeEach(async () => {
  await prepareDatabase();
  [admin, alice, bob, carol] = [
    await createUser("admin"),
    await createUser("alice"),
    await createUser("bob"),
    await createUser("carol"),
  ];
  gameId = await createGame("Helldivers 2", 4);
  slug = await communities.createCommunity(alice, {
    name: "Escouade",
    description: "Le soir",
    visibility: "private",
    gameId: null,
  });
  const [row] = await db.select().from(community).where(eq(community.slug, slug));
  id = row!.id;
  await communities.joinCommunity(bob, { token: row!.inviteToken });
  room = (await communities.getCommunity(alice, slug)).membership!.channels[0]!.id;
  words = await chat.sendMessage(bob, room, {
    clientId: randomUUID(),
    content: "propos déplacés",
    replyToId: null,
  });
});
afterAll(async () => await sqlClient.end());

const send = (reporter: string, subject: ReportSubject) =>
  moderation.createReport(reporter, { subject, reason: "harassment", details: null });
const aboutMessage = () => ({ kind: "message", messageId: words }) as const;
const aboutGroup = () => ({ kind: "community", community: slug }) as const;

it("le texte signalé reste lisible par la modération après sa suppression, puis s'efface", async () => {
  await send(alice, aboutMessage());
  await send(alice, aboutMessage());
  await chat.deleteMessage(bob, words);
  const reports = await moderation.listReports();
  expect(reports).toMatchObject([
    {
      kind: "message",
      excerpt: "propos déplacés",
      messageId: null,
      target: { username: "bob" },
      community: { name: "Escouade", suspended: false },
      reporter: { username: "alice" },
    },
  ]);
  const handledSince = async (days: number) => {
    await db.update(report).set({ handledAt: new Date(Date.now() - days * 86_400_000) });
    await purgeOldData();
    return (await db.select().from(report))[0]!.excerpt;
  };
  await purgeOldData();
  expect((await moderation.listReports())[0]!.excerpt).toBe("propos déplacés");
  await moderation.handleReport(admin, reports[0]!.id, "resolved");
  expect(await handledSince(29)).toBe("propos déplacés");
  expect(await handledSince(31)).toBeNull();
});

it("on ne signale que ce qu'on peut lire, et pas ses propres textes", async () => {
  expect(await codeOf(send(carol, aboutMessage()))).toBe("channel_not_found");
  expect(await codeOf(send(carol, aboutGroup()))).toBe("community_not_found");
  expect(await codeOf(send(bob, aboutMessage()))).toBe("self_report");
  expect(await codeOf(send(alice, aboutGroup()))).toBe("self_report");
  expect(await codeOf(send(bob, { kind: "user", targetUserId: bob }))).toBe("self_report");
  // Un message et son auteur sont deux signalements distincts
  await send(alice, aboutMessage());
  await send(alice, { kind: "user", targetUserId: bob });
  expect(await moderation.listReports()).toHaveLength(2);
});

it("les administrateurs sont prévenus, une fois tant qu'ils n'ont pas lu", async () => {
  await db.update(user).set({ role: "admin" }).where(eq(user.id, admin));
  const alerts = () => db.$count(notification, eq(notification.type, "report_received"));
  await send(alice, aboutMessage());
  await send(bob, aboutGroup());
  expect(await alerts()).toBe(1);
  await markNotificationsRead(admin);
  await send(alice, { kind: "user", targetUserId: bob });
  expect(await alerts()).toBe(2);
  // Celui qui signale n'a pas à être prévenu
  await markNotificationsRead(admin);
  await send(admin, { kind: "user", targetUserId: bob });
  expect(await alerts()).toBe(2);
});

it("un administrateur ne retire qu'un message signalé", async () => {
  expect(await codeOf(moderation.removeReportedMessage(admin, words))).toBe("message_not_found");
  await send(alice, aboutMessage());
  expect((await moderation.listReports())[0]!.messageId).toBe(words);
  await moderation.removeReportedMessage(admin, words);
  expect((await chat.listMessages(alice, room, {})).items).toEqual([]);
  expect(await db.select().from(auditLog)).toMatchObject([
    { actorId: admin, action: "message.delete", target: String(words) },
  ]);
});

it("suspendre une communauté coupe tout ce qui s'y passe ; la rétablir rend tout", async () => {
  await send(bob, aboutGroup());
  const callId = await calls.createCall(alice, {
    gameId,
    message: null,
    slots: null,
    minutes: 60,
    audience: "community",
    recipientIds: [],
    community: slug,
  });
  const token = (await calls.getCall(alice, callId)).shareToken!;
  const sessionId = await sessions.createSession(alice, {
    gameId,
    title: null,
    description: null,
    durationMinutes: 60,
    maxPlayers: null,
    slots: [new Date(Date.now() + 10 * 60_000)],
    inviteeIds: [],
    community: slug,
  });
  await moderation.setCommunitySuspended(admin, id, true);
  expect((await moderation.listReports())[0]).toMatchObject({
    kind: "community",
    excerpt: "Escouade\nLe soir",
    target: null,
    community: { suspended: true },
  });
  expect(await codeOf(communities.getCommunity(alice, slug))).toBe("community_not_found");
  expect(await codeOf(chat.listMessages(bob, room, {}))).toBe("channel_not_found");
  expect(await calls.listActiveCalls(bob)).toEqual([]);
  expect(await codeOf(calls.getCallPreview(token))).toBe("call_not_found");
  for (const by of [{ callId }, { token }])
    expect(await codeOf(calls.respondToCall(bob, by, "joining"))).toBe("call_not_found");
  expect(await codeOf(sessions.getPlannedSession(bob, sessionId))).toBe("session_not_found");
  const reminders = () => db.$count(notification, eq(notification.type, "session_reminder"));
  await sessions.sendReminders();
  expect(await reminders()).toBe(0);

  await moderation.setCommunitySuspended(admin, id, false);
  expect(await communities.getCommunity(bob, slug)).toMatchObject({ role: "member" });
  await calls.respondToCall(bob, { callId }, "joining");
  await sessions.sendReminders();
  expect(await reminders()).toBeGreaterThan(0);
  expect((await db.select().from(auditLog)).map((row) => row.action)).toEqual([
    "community.suspend",
    "community.restore",
  ]);
});

it("export sans le texte d'autrui ; un signalement survit à la communauté, pas au joueur visé", async () => {
  await send(alice, aboutMessage());
  await send(bob, aboutGroup());
  const [row] = await db.select().from(user).where(eq(user.id, alice));
  const data = await exportUserData(row!);
  expect(data).toMatchObject({ reports: [{ kind: "message", reason: "harassment" }] });
  expect(JSON.stringify(data)).not.toContain("propos déplacés");
  await communities.deleteCommunity(alice, slug);
  expect(await moderation.listReports()).toHaveLength(2);
  await deleteUser(bob);
  expect(await moderation.listReports()).toMatchObject([
    { kind: "community", excerpt: "Escouade\nLe soir", community: null, reporter: null },
  ]);
});
