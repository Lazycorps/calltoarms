import { and, asc, desc, eq, gt, inArray, isNull, lt, ne, sql } from "drizzle-orm";
import messages from "../../../i18n/locales/fr.json";
import type {
  ChannelUnread,
  MessageDTO,
  MessagePage,
  ReactionCount,
} from "../../../shared/types/api";
import { CHAT_LIMITS, findMentions } from "../../../shared/utils/chat";
import { canModerate } from "../../../shared/utils/community";
import {
  channel,
  channelRead,
  community,
  communityMember,
  message,
  messageReaction,
  notification,
  user,
} from "../../database/schema";
import { type Tx, db } from "../drizzle";
import { fail } from "../errors";
import { publish } from "../realtime";
import { notify } from "./notificationService";
import {
  activeUser,
  findChannel,
  findCommunity,
  getChannelAudience,
  notBlockedWith,
  playerColumns,
  toPlayerCard,
} from "./visibilityService";

type MessageRow = typeof message.$inferSelect;

/** Messages que `viewerId` peut lire : ni supprimés, ni d'un joueur bloqué ou suspendu */
const readable = (viewerId: string) =>
  and(isNull(message.deletedAt), activeUser, notBlockedWith(viewerId, message.authorId));

// ---------------------------------------------------------------- Salons

/** Premier salon d'une nouvelle communauté */
export async function createFirstChannel(tx: Tx, communityId: string): Promise<void> {
  await tx.insert(channel).values({ communityId, name: messages.chat.firstChannel });
}

async function ownCommunity(userId: string, slug: string) {
  const found = await findCommunity(userId, slug);
  if (!found.member) throw fail(404, "community_not_found");
  if (found.member.role !== "owner") throw fail(403, "community_forbidden");
  return found.community.id;
}

async function ownChannel(userId: string, channelId: string) {
  const found = await findChannel(userId, channelId);
  if (found.role !== "owner") throw fail(403, "community_forbidden");
  return found;
}

const announceCommunity = async (communityId: string) => {
  const members = await db
    .select({ userId: communityMember.userId })
    .from(communityMember)
    .where(eq(communityMember.communityId, communityId));
  await publish(
    members.map((member) => member.userId),
    { type: "community", id: communityId },
  );
};

const lockCommunity = async (tx: Tx, id: string) =>
  await tx.select({ id: community.id }).from(community).where(eq(community.id, id)).for("update");

export async function createChannel(userId: string, slug: string, name: string): Promise<string> {
  const communityId = await ownCommunity(userId, slug);
  const id = await db.transaction(async (tx) => {
    await lockCommunity(tx, communityId);
    const count = await tx.$count(channel, eq(channel.communityId, communityId));
    if (count >= CHAT_LIMITS.channels) throw fail(409, "too_many_channels");
    const [row] = await tx
      .insert(channel)
      .values({ communityId, name })
      .returning({ id: channel.id });
    return row!.id;
  });
  await announceCommunity(communityId);
  return id;
}

export async function renameChannel(userId: string, channelId: string, name: string) {
  const { communityId } = await ownChannel(userId, channelId);
  await db.update(channel).set({ name }).where(eq(channel.id, channelId));
  await announceCommunity(communityId);
}

export async function deleteChannel(userId: string, channelId: string): Promise<void> {
  const { communityId } = await ownChannel(userId, channelId);
  await db.transaction(async (tx) => {
    await lockCommunity(tx, communityId);
    if ((await tx.$count(channel, eq(channel.communityId, communityId))) <= 1)
      throw fail(409, "last_channel");
    await tx.delete(channel).where(eq(channel.id, channelId));
  });
  await announceCommunity(communityId);
}

// ---------------------------------------------------------------- Lecture

async function toDTOs(viewerId: string, rows: MessageRow[]): Promise<MessageDTO[]> {
  if (!rows.length) return [];
  const ids = rows.map((row) => row.id);
  const replyIds = rows.flatMap((row) => (row.replyToId ? [row.replyToId] : []));
  const peopleIds = [...new Set(rows.flatMap((row) => [row.authorId, ...row.mentions]))];
  const [people, reactions, replies] = await Promise.all([
    db.select(playerColumns).from(user).where(inArray(user.id, peopleIds)),
    db
      .select({
        messageId: messageReaction.messageId,
        emoji: messageReaction.emoji,
        count: sql<number>`count(*)::int`,
        mine: sql<boolean>`bool_or(${messageReaction.userId} = ${viewerId})`,
      })
      .from(messageReaction)
      .innerJoin(user, eq(user.id, messageReaction.userId))
      .where(
        and(
          inArray(messageReaction.messageId, ids),
          activeUser,
          notBlockedWith(viewerId, messageReaction.userId),
        ),
      )
      .groupBy(messageReaction.messageId, messageReaction.emoji)
      .orderBy(sql`min(${messageReaction.createdAt})`),
    replyIds.length
      ? db
          .select({ id: message.id, content: message.content, author: playerColumns })
          .from(message)
          .innerJoin(user, eq(user.id, message.authorId))
          .where(and(inArray(message.id, replyIds), readable(viewerId)))
      : [],
  ]);
  const cards = new Map(people.map((row) => [row.id, toPlayerCard(row)]));
  return rows.map((row) => {
    const reply = replies.find((item) => item.id === row.replyToId);
    return {
      id: row.id,
      clientId: row.clientId,
      author: cards.get(row.authorId)!,
      content: row.content,
      reply: reply
        ? {
            id: reply.id,
            author: toPlayerCard(reply.author).displayName,
            excerpt: reply.content.slice(0, 140),
          }
        : null,
      mentions: row.mentions.flatMap((id) => cards.get(id)?.username ?? []),
      mentionsMe: row.mentions.includes(viewerId),
      reactions: reactions
        .filter((item) => item.messageId === row.id)
        .map(({ emoji, count, mine }): ReactionCount => ({ emoji, count, mine })),
      createdAt: row.createdAt.toISOString(),
      editedAt: row.editedAt?.toISOString() ?? null,
    };
  });
}

/** Une page de messages, du plus ancien au plus récent. Sans borne : les derniers. */
export async function listMessages(
  userId: string,
  channelId: string,
  range: { before?: number; after?: number },
): Promise<MessagePage> {
  await findChannel(userId, channelId);
  const forward = range.after !== undefined;
  const rows = await db
    .select({ message })
    .from(message)
    .innerJoin(user, eq(user.id, message.authorId))
    .where(
      and(
        eq(message.channelId, channelId),
        readable(userId),
        range.before === undefined ? undefined : lt(message.id, range.before),
        range.after === undefined ? undefined : gt(message.id, range.after),
      ),
    )
    .orderBy(forward ? asc(message.id) : desc(message.id))
    .limit(CHAT_LIMITS.page + 1);
  const page = rows.slice(0, CHAT_LIMITS.page).map((row) => row.message);
  const [read] = await db
    .select({ messageId: channelRead.messageId })
    .from(channelRead)
    .where(and(eq(channelRead.userId, userId), eq(channelRead.channelId, channelId)));
  return {
    items: await toDTOs(userId, forward ? page : page.reverse()),
    more: rows.length > CHAT_LIMITS.page,
    lastRead: read?.messageId ?? null,
  };
}

/** Message lisible par le joueur, avec son salon ; 404 sinon */
export async function findMessage(userId: string, messageId: number) {
  const [row] = await db
    .select({ message })
    .from(message)
    .innerJoin(user, eq(user.id, message.authorId))
    .where(and(eq(message.id, messageId), readable(userId)));
  if (!row) throw fail(404, "message_not_found");
  return { row: row.message, channel: await findChannel(userId, row.message.channelId) };
}

export async function getMessage(userId: string, messageId: number): Promise<MessageDTO> {
  const { row } = await findMessage(userId, messageId);
  return (await toDTOs(userId, [row]))[0]!;
}

// ---------------------------------------------------------------- Écriture

/** Joueurs cités dans le texte, parmi ceux qui peuvent lire l'auteur */
async function resolveMentions(content: string, audience: string[]): Promise<string[]> {
  const names = findMentions(content);
  if (!names.length || !audience.length) return [];
  const rows = await db
    .select({ id: user.id })
    .from(user)
    .where(and(inArray(user.id, audience), inArray(sql`lower(${user.username})`, names)));
  return rows.map((row) => row.id);
}

export interface SendInput {
  clientId: string;
  content: string;
  replyToId: number | null;
}

export async function sendMessage(
  userId: string,
  channelId: string,
  input: SendInput,
): Promise<number> {
  const target = await findChannel(userId, channelId);
  const audience = await getChannelAudience(userId, target.communityId);
  const mentions = new Set(await resolveMentions(input.content, audience));
  if (input.replyToId !== null) {
    const reply = await findMessage(userId, input.replyToId);
    if (reply.row.channelId !== channelId) throw fail(404, "message_not_found");
    // Répondre à quelqu'un le prévient, comme une mention
    if (audience.includes(reply.row.authorId)) mentions.add(reply.row.authorId);
  }
  const sent = await db.transaction(async (tx) => {
    // Un envoi à la fois par salon : un identifiant plus petit n'apparaît jamais après un plus grand
    const [open] = await tx
      .select({ id: channel.id })
      .from(channel)
      .where(eq(channel.id, channelId))
      .for("no key update");
    if (!open) throw fail(404, "channel_not_found");
    const [row] = await tx
      .insert(message)
      .values({ ...input, channelId, authorId: userId, mentions: [...mentions] })
      .onConflictDoNothing()
      .returning({ id: message.id });
    if (row) return { id: row.id, added: true };
    // Envoi répété après une coupure
    const [existing] = await tx
      .select({ id: message.id })
      .from(message)
      .where(and(eq(message.authorId, userId), eq(message.clientId, input.clientId)));
    return { id: existing!.id, added: false };
  });
  if (!sent.added) return sent.id;

  const signal = { type: "message" as const, id: channelId, messageId: sent.id };
  await publish([userId], signal);
  await publish(
    audience.filter((id) => !mentions.has(id)),
    { ...signal, fresh: true },
  );
  await publish([...mentions], { ...signal, fresh: true, mention: true });
  await notify({
    userIds: [...mentions],
    type: "community_mention",
    actorId: userId,
    communityId: target.communityId,
    data: { communitySlug: target.slug, channelId, community: target.communityName },
  });
  return sent.id;
}

/** Signale qu'un message déjà affiché a changé */
async function refreshMessage(
  userId: string,
  communityId: string,
  row: MessageRow,
  removed?: boolean,
) {
  await publish([userId, ...(await getChannelAudience(userId, communityId))], {
    type: "message",
    id: row.channelId,
    messageId: row.id,
    removed,
  });
}

export async function editMessage(
  userId: string,
  messageId: number,
  content: string,
): Promise<void> {
  const { row, channel: target } = await findMessage(userId, messageId);
  if (row.authorId !== userId) throw fail(403, "community_forbidden");
  const audience = await getChannelAudience(userId, target.communityId);
  // Ceux qui étaient déjà prévenus le restent ; en ajouter après coup ne notifie personne
  const mentions = new Set([...row.mentions, ...(await resolveMentions(content, audience))]);
  await db
    .update(message)
    .set({ content, mentions: [...mentions], editedAt: new Date() })
    .where(and(eq(message.id, messageId), isNull(message.deletedAt)));
  await refreshMessage(userId, target.communityId, row);
}

/** Par son auteur, ou par un modérateur */
export async function deleteMessage(userId: string, messageId: number): Promise<void> {
  const { row, channel: target } = await findMessage(userId, messageId);
  if (row.authorId !== userId && !canModerate(target.role)) throw fail(403, "community_forbidden");
  await db.update(message).set({ deletedAt: new Date() }).where(eq(message.id, messageId));
  // L'auteur et le modérateur n'ont pas forcément le même public
  await refreshMessage(row.authorId, target.communityId, row, true);
  if (userId !== row.authorId) await refreshMessage(userId, target.communityId, row, true);
}

/** Pour la modération, qui a déjà vérifié son droit */
export async function removeMessage(messageId: number, communityId: string): Promise<void> {
  const [row] = await db
    .update(message)
    .set({ deletedAt: new Date() })
    .where(and(eq(message.id, messageId), isNull(message.deletedAt)))
    .returning();
  if (row) await refreshMessage(row.authorId, communityId, row, true);
}

export async function react(
  userId: string,
  messageId: number,
  emoji: string,
  on: boolean,
): Promise<void> {
  const { row, channel: target } = await findMessage(userId, messageId);
  if (on)
    await db.insert(messageReaction).values({ messageId, userId, emoji }).onConflictDoNothing();
  else
    await db
      .delete(messageReaction)
      .where(
        and(
          eq(messageReaction.messageId, messageId),
          eq(messageReaction.userId, userId),
          eq(messageReaction.emoji, emoji),
        ),
      );
  await refreshMessage(userId, target.communityId, row);
}

// ---------------------------------------------------------------- Non-lus

export async function markRead(
  userId: string,
  channelId: string,
  messageId: number,
): Promise<void> {
  await findChannel(userId, channelId);
  await db
    .insert(channelRead)
    .values({ userId, channelId, messageId })
    .onConflictDoUpdate({
      target: [channelRead.userId, channelRead.channelId],
      // Un onglet en retard ne fait pas revenir en arrière
      set: { messageId: sql`greatest(${channelRead.messageId}, excluded."messageId")` },
    });
  const seen = await db
    .update(notification)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(notification.userId, userId),
        eq(notification.type, "community_mention"),
        isNull(notification.readAt),
        sql`${notification.data}->>'channelId' = ${channelId}`,
      ),
    )
    .returning({ id: notification.id });
  if (seen.length) await publish([userId], { type: "notification" });
  // Les autres onglets du joueur remettent leur compteur à zéro
  await publish([userId], { type: "unread" });
}

/** Messages non lus par salon, depuis l'arrivée du joueur dans la communauté */
export async function listUnread(userId: string): Promise<ChannelUnread[]> {
  const rows = await db
    .select({
      channelId: channel.id,
      slug: community.slug,
      notify: communityMember.notify,
      unread: sql<number>`count(${user.id})::int`,
      mentions: sql<number>`(count(${user.id}) filter (where ${userId}::uuid = any(${message.mentions})))::int`,
    })
    .from(communityMember)
    .innerJoin(community, eq(community.id, communityMember.communityId))
    .innerJoin(channel, eq(channel.communityId, community.id))
    .leftJoin(
      channelRead,
      and(eq(channelRead.channelId, channel.id), eq(channelRead.userId, userId)),
    )
    .leftJoin(
      message,
      and(
        eq(message.channelId, channel.id),
        gt(message.id, sql`coalesce(${channelRead.messageId}, 0)`),
        gt(message.createdAt, communityMember.joinedAt),
        ne(message.authorId, userId),
        isNull(message.deletedAt),
        notBlockedWith(userId, message.authorId),
      ),
    )
    // Compté par auteur actif : les messages d'un joueur suspendu disparaissent
    .leftJoin(user, and(eq(user.id, message.authorId), activeUser))
    .where(and(eq(communityMember.userId, userId), isNull(community.suspendedAt)))
    .groupBy(channel.id, community.slug, communityMember.notify);
  return rows;
}
