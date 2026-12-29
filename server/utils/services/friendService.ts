import { and, eq, ilike, isNotNull, ne, or, sql } from "drizzle-orm";
import type { FriendDTO, PlayerCard } from "../../../shared/types/api";
import { block, callRecipient, call, friendship, mute, user } from "../../database/schema";
import { db } from "../drizzle";
import { fail } from "../errors";
import { publish } from "../realtime";
import { notify } from "./notificationService";
import {
  activeUser,
  findVisiblePlayer,
  getFriends,
  getFriendsPresence,
  getRelation,
  notBlockedWith,
  playerColumns,
  toPlayerCard,
} from "./visibilityService";

const pairOf = (a: string, b: string) =>
  a < b ? { userAId: a, userBId: b } : { userAId: b, userBId: a };

const isPair = (a: string, b: string) => {
  const pair = pairOf(a, b);
  return and(eq(friendship.userAId, pair.userAId), eq(friendship.userBId, pair.userBId));
};

export async function listFriends(userId: string): Promise<FriendDTO[]> {
  const [friends, presences, mutes] = await Promise.all([
    getFriends(userId),
    getFriendsPresence(userId),
    db
      .select({ id: mute.mutedUserId })
      .from(mute)
      .where(and(eq(mute.userId, userId), isNotNull(mute.mutedUserId))),
  ]);
  const muted = new Set(mutes.map((row) => row.id));
  return friends.map((friend) => ({
    ...toPlayerCard(friend),
    presence: presences.get(friend.id) ?? null,
    muted: muted.has(friend.id),
  }));
}

export async function listRequests(
  userId: string,
): Promise<{ incoming: PlayerCard[]; outgoing: PlayerCard[] }> {
  const rows = await db
    .select({ requesterId: friendship.requesterId, player: playerColumns })
    .from(friendship)
    .innerJoin(
      user,
      sql`${user.id} = case when ${friendship.userAId} = ${userId} then ${friendship.userBId} else ${friendship.userAId} end`,
    )
    .where(
      and(
        eq(friendship.status, "pending"),
        or(eq(friendship.userAId, userId), eq(friendship.userBId, userId)),
        activeUser,
      ),
    );
  const cards = (mine: boolean) =>
    rows
      .filter((row) => (row.requesterId === userId) === mine)
      .map((row) => toPlayerCard(row.player));
  return { incoming: cards(false), outgoing: cards(true) };
}

export async function searchPlayers(viewerId: string, query: string): Promise<PlayerCard[]> {
  const pattern = `${query.replaceAll(/[\\%_]/g, String.raw`\$&`)}%`;
  const rows = await db
    .select(playerColumns)
    .from(user)
    .where(
      and(
        or(ilike(user.username, pattern), ilike(user.displayName, pattern)),
        eq(user.discoverable, true),
        ne(user.id, viewerId),
        activeUser,
        notBlockedWith(viewerId, user.id),
      ),
    )
    .orderBy(sql`lower(${user.username})`)
    .limit(20);
  return rows.map(toPlayerCard);
}

/** Demande d'ami ; une demande croisée vaut acceptation */
export async function requestFriend(
  userId: string,
  target: { id: string } | { friendCode: string },
): Promise<"requested" | "accepted"> {
  const other = await findVisiblePlayer(userId, target);
  if (other.id === userId) throw fail(400, "self_request");
  const relation = await getRelation(userId, other.id);
  if (relation === "friend") return "accepted";
  if (relation === "outgoing") return "requested";
  if (relation === "incoming") {
    await acceptFriend(userId, other.id);
    return "accepted";
  }
  const inserted = await db
    .insert(friendship)
    .values({ ...pairOf(userId, other.id), requesterId: userId })
    .onConflictDoNothing()
    .returning({ id: friendship.requesterId });
  if (inserted.length) {
    await notify({ userIds: [other.id], type: "friend_request", actorId: userId });
    await publish([userId, other.id], { type: "friends" });
  }
  return "requested";
}

export async function acceptFriend(userId: string, requesterId: string): Promise<void> {
  const updated = await db
    .update(friendship)
    .set({ status: "accepted", acceptedAt: new Date() })
    .where(
      and(
        isPair(userId, requesterId),
        eq(friendship.status, "pending"),
        eq(friendship.requesterId, requesterId),
      ),
    )
    .returning({ id: friendship.requesterId });
  if (!updated.length || userId === requesterId) throw fail(404, "not_found");
  await notify({ userIds: [requesterId], type: "friend_accepted", actorId: userId });
  await publish([userId, requesterId], { type: "friends" });
}

/** Retire un ami, refuse ou annule une demande */
export async function removeFriend(userId: string, otherId: string): Promise<void> {
  const removed = await db
    .delete(friendship)
    .where(isPair(userId, otherId))
    .returning({ id: friendship.requesterId });
  if (removed.length) await publish([userId, otherId], { type: "friends" });
}

export async function blockPlayer(userId: string, otherId: string): Promise<void> {
  if (userId === otherId) throw fail(400, "self_request");
  const [exists] = await db.select({ id: user.id }).from(user).where(eq(user.id, otherId));
  if (!exists) throw fail(404, "player_not_found");
  await db.transaction(async (tx) => {
    await tx.insert(block).values({ blockerId: userId, blockedId: otherId }).onConflictDoNothing();
    await tx.delete(friendship).where(isPair(userId, otherId));
    // Chacun quitte les appels de l'autre
    for (const [host, guest] of [
      [userId, otherId],
      [otherId, userId],
    ] as const) {
      await tx
        .delete(callRecipient)
        .where(
          and(
            eq(callRecipient.userId, guest),
            sql`${callRecipient.callId} in (select ${call.id} from ${call} where ${call.hostId} = ${host})`,
          ),
        );
    }
  });
  await publish([userId, otherId], { type: "friends" });
  await publish([userId, otherId], { type: "call" });
}

export async function unblockPlayer(userId: string, otherId: string): Promise<void> {
  await db.delete(block).where(and(eq(block.blockerId, userId), eq(block.blockedId, otherId)));
}

export async function listBlocked(userId: string): Promise<PlayerCard[]> {
  const rows = await db
    .select(playerColumns)
    .from(block)
    .innerJoin(user, eq(user.id, block.blockedId))
    .where(eq(block.blockerId, userId));
  return rows.map(toPlayerCard);
}

export async function setMute(
  userId: string,
  target: { mutedUserId: string } | { gameId: number },
  muted: boolean,
): Promise<void> {
  if (muted) {
    await db
      .insert(mute)
      .values({ userId, ...target })
      .onConflictDoNothing();
    return;
  }
  const match =
    "gameId" in target ? eq(mute.gameId, target.gameId) : eq(mute.mutedUserId, target.mutedUserId);
  await db.delete(mute).where(and(eq(mute.userId, userId), match));
}
