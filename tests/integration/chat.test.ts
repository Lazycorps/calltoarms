import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeEach, expect, it } from "vite-plus/test";
import { community, message, notification, user } from "../../server/database/schema";
import { db, sqlClient } from "../../server/utils/drizzle";
import * as chat from "../../server/utils/services/chatService";
import * as communities from "../../server/utils/services/communityService";
import { blockPlayer } from "../../server/utils/services/friendService";
import { deleteUser, exportUserData, purgeOldData } from "../../server/utils/services/userService";
import { CHAT_LIMITS } from "../../shared/utils/chat";
import { codeOf, createUser, prepareDatabase } from "./setup";

let alice: string, bob: string, carol: string, dave: string, slug: string, room: string;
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
  slug = await communities.createCommunity(alice, {
    name: "Escouade",
    description: null,
    visibility: "private",
    gameId: null,
  });
  await enter(bob);
  await enter(carol);
  room = (await communities.getCommunity(alice, slug)).membership!.channels[0]!.id;
});
afterAll(async () => await sqlClient.end());

const say = (author: string, content: string, replyToId: number | null = null) =>
  chat.sendMessage(author, room, { clientId: randomUUID(), content, replyToId });
const texts = async (viewer: string) =>
  (await chat.listMessages(viewer, room, {})).items.map((item) => item.content);
const unread = async (userId: string) => {
  const { unread: total, mentions } = (await chat.listUnread(userId)).find(
    (item) => item.channelId === room,
  )!;
  return [total, mentions];
};
const mentioned = async (userId: string) =>
  await db.$count(
    notification,
    and(eq(notification.userId, userId), eq(notification.type, "community_mention")),
  );

it("envois simultanés : tout s'enchaîne sans trou ni doublon, dans les deux sens", async () => {
  const total = CHAT_LIMITS.page * 2 + 5;
  await Promise.all(
    Array.from({ length: total }, (_, index) => say([alice, bob][index % 2]!, `n${index}`)),
  );
  const back: number[] = [];
  for (let before: number | undefined, more = true; more; before = back[0]) {
    const page = await chat.listMessages(carol, room, { before });
    back.unshift(...page.items.map((item) => item.id));
    more = page.more;
  }
  const forward: number[] = [];
  for (let more = true; more;) {
    const page = await chat.listMessages(carol, room, { after: forward.at(-1) ?? 0 });
    forward.push(...page.items.map((item) => item.id));
    more = page.more;
  }
  expect(new Set(back).size).toBe(total);
  expect(forward).toEqual(back);
  expect(back).toEqual(back.toSorted((a, b) => a - b));
});

it("un envoi répété après une coupure ne compte qu'une fois", async () => {
  const input = { clientId: randomUUID(), content: "salut @bob", replyToId: null };
  const [first, second] = await Promise.all([
    chat.sendMessage(alice, room, input),
    chat.sendMessage(alice, room, input),
  ]);
  expect(second).toBe(first);
  expect(await texts(bob)).toEqual(["salut @bob"]);
  expect(await mentioned(bob)).toBe(1);
});

it("non-lus et mentions, remis à zéro par la lecture", async () => {
  await say(alice, "avant");
  await enter(dave);
  // L'historique d'avant l'arrivée n'est pas « non lu »
  expect(await unread(dave)).toEqual([0, 0]);
  await say(alice, "bonsoir @bob @inconnu");
  const last = await say(bob, "prêt");
  expect(await unread(alice)).toEqual([1, 0]);
  expect(await unread(bob)).toEqual([2, 1]);
  expect(await unread(dave)).toEqual([2, 0]);
  await chat.markRead(bob, room, last);
  // Un onglet en retard ne fait pas revenir en arrière
  await chat.markRead(bob, room, 1);
  expect(await unread(bob)).toEqual([0, 0]);
  const [seen] = await db.select().from(notification).where(eq(notification.userId, bob));
  expect(seen).toMatchObject({ data: { communitySlug: slug, channelId: room } });
  expect(seen!.readAt).not.toBeNull();
});

it("répondre prévient l'auteur, et le message d'origine peut disparaître", async () => {
  const first = await say(alice, "qui vient ?");
  await say(bob, "moi", first);
  expect(await mentioned(alice)).toBe(1);
  const reply = async () => (await chat.listMessages(carol, room, {})).items.at(-1)!.reply;
  expect(await reply()).toEqual({ id: first, author: "alice", excerpt: "qui vient ?" });
  await chat.deleteMessage(alice, first);
  expect(await reply()).toBeNull();
  expect(await codeOf(say(bob, "encore", first))).toBe("message_not_found");
});

it("deux joueurs bloqués ne se lisent pas, ne se citent pas et ne se comptent pas", async () => {
  await say(alice, "ancien");
  await blockPlayer(bob, alice);
  const id = await say(alice, "coucou @bob");
  await chat.react(alice, id, "👍", true);
  const answer = await say(carol, "réponse", id);
  expect(await texts(bob)).toEqual(["réponse"]);
  expect((await chat.getMessage(bob, answer)).reply).toBeNull();
  expect(await unread(bob)).toEqual([1, 0]);
  expect(await mentioned(bob)).toBe(0);
  expect(await codeOf(chat.react(bob, id, "👍", true))).toBe("message_not_found");
  await chat.react(alice, answer, "🔥", true);
  expect((await chat.getMessage(bob, answer)).reactions).toEqual([]);
  expect((await chat.getMessage(carol, answer)).reactions).toEqual([
    { emoji: "🔥", count: 1, mine: false },
  ]);
  // Un joueur suspendu disparaît aussi
  await db.update(user).set({ suspendedAt: new Date() }).where(eq(user.id, carol));
  expect(await texts(bob)).toEqual([]);
  expect(await unread(bob)).toEqual([0, 0]);
});

it("chacun modifie ses messages ; un modérateur supprime ceux des autres", async () => {
  const id = await say(bob, "brouillon");
  expect(await codeOf(chat.editMessage(alice, id, "piraté"))).toBe("community_forbidden");
  await chat.editMessage(bob, id, "propre");
  expect(await chat.getMessage(alice, id)).toMatchObject({
    content: "propre",
    editedAt: expect.any(String),
  });
  expect(await codeOf(chat.deleteMessage(carol, id))).toBe("community_forbidden");
  await chat.deleteMessage(alice, id);
  expect(await texts(bob)).toEqual([]);
  expect(await codeOf(chat.editMessage(bob, id, "retour"))).toBe("message_not_found");
  // Gardé 30 jours, puis effacé
  await purgeOldData();
  expect(await db.$count(message)).toBe(1);
  await db.update(message).set({ deletedAt: new Date(Date.now() - 31 * 86_400_000) });
  await purgeOldData();
  expect(await db.$count(message)).toBe(0);
});

it("l'accès s'arrête au départ, et ne s'ouvre jamais à un inconnu", async () => {
  const id = await say(alice, "secret");
  expect(await codeOf(chat.listMessages(dave, room, {}))).toBe("channel_not_found");
  expect(await codeOf(chat.getMessage(dave, id))).toBe("channel_not_found");
  await communities.removeMember(alice, slug, bob, true);
  expect(await codeOf(chat.listMessages(bob, room, {}))).toBe("channel_not_found");
  expect(await codeOf(say(bob, "je reste"))).toBe("channel_not_found");
  expect(await chat.listUnread(bob)).toEqual([]);
});

it("les salons sont gérés par le propriétaire, et il en reste toujours un", async () => {
  expect(await codeOf(chat.createChannel(bob, slug, "secret"))).toBe("community_forbidden");
  expect(await codeOf(chat.deleteChannel(alice, room))).toBe("last_channel");
  const second = await chat.createChannel(alice, slug, "stratégie");
  await chat.renameChannel(alice, second, "tactique");
  const names = async () =>
    (await communities.getCommunity(bob, slug)).membership!.channels.map((item) => item.name);
  expect(await names()).toEqual(["général", "tactique"]);
  await chat.deleteChannel(alice, room);
  expect(await names()).toEqual(["tactique"]);
});

it("supprimer son compte efface ses messages et ses réactions", async () => {
  const id = await say(bob, "au revoir");
  const kept = await say(alice, "à bientôt", id);
  await chat.react(bob, kept, "😢", true);
  const [row] = await db.select().from(user).where(eq(user.id, bob));
  expect(await exportUserData(row!)).toMatchObject({
    messages: [{ community: "Escouade", content: "au revoir" }],
    reactions: [{ emoji: "😢" }],
  });
  await deleteUser(bob);
  expect((await chat.listMessages(alice, room, {})).items).toMatchObject([
    { id: kept, reply: null, reactions: [] },
  ]);
});
