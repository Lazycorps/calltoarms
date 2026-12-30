import { randomBytes } from "node:crypto";
import { and, desc, eq, ilike, inArray, isNull, ne, notExists, sql } from "drizzle-orm";
import type {
  CommunityCard,
  CommunityDTO,
  CommunityNotify,
  CommunityPreview,
  CommunityRole,
  PlayerCard,
} from "../../../shared/types/api";
import { COMMUNITY_LIMITS, canModerate, canRemove } from "../../../shared/utils/community";
import {
  channel,
  community,
  communityBan,
  communityMember,
  game,
  notification,
  user,
} from "../../database/schema";
import { type Tx, db } from "../drizzle";
import { fail } from "../errors";
import { publish } from "../realtime";
import { createFirstChannel } from "./chatService";
import { getGame } from "./gameService";
import { closeToMember, openToMember } from "./groupPlayService";
import { notify } from "./notificationService";
import {
  activeUser,
  findCommunity,
  getCommunityMembers,
  getFriendIds,
  playerColumns,
  toGameCard,
  toPlayerCard,
} from "./visibilityService";

type CommunityRow = typeof community.$inferSelect;

export interface CommunityInput {
  name: string;
  description: string | null;
  visibility: "private" | "public";
  gameId: number | null;
}

const newToken = () => randomBytes(12).toString("base64url");
/** Noms pris par des adresses de l'API */
const RESERVED = new Set(["discover", "join"]);

function toSlug(name: string): string {
  const slug = name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "communaute";
}

async function checkInput(input: CommunityInput): Promise<void> {
  if (input.gameId) await getGame({ id: input.gameId });
  else if (input.visibility === "public") throw fail(400, "community_game_required");
}

const memberIds = async (communityId: string) =>
  (
    await db
      .select({ userId: communityMember.userId })
      .from(communityMember)
      .where(eq(communityMember.communityId, communityId))
  ).map((row) => row.userId);

/** `also` : joueurs concernés qui ne sont plus membres */
const announce = async (communityId: string, also: string[] = []) =>
  await publish([...(await memberIds(communityId)), ...also], {
    type: "community",
    id: communityId,
  });

/** Appels et sessions de groupe à recharger, après un changement de membres */
async function refreshPlay(userIds: string[]): Promise<void> {
  await publish(userIds, { type: "call" });
  await publish(userIds, { type: "session" });
}

/** Membre dont le rôle convient ; 404 pour un non-membre, 403 si son rôle ne suffit pas */
async function requireRole(
  userId: string,
  slug: string,
  allowed: (role: CommunityRole) => boolean = () => true,
) {
  const found = await findCommunity(userId, slug);
  if (!found.member) throw fail(404, "community_not_found");
  if (!allowed(found.member.role)) throw fail(403, "community_forbidden");
  return { community: found.community, member: found.member };
}
const isOwner = (role: CommunityRole) => role === "owner";

/** Verrouille la communauté : ses membres et leurs rôles ne changent plus jusqu'à la fin */
async function lock(tx: Tx, communityId: string) {
  const [row] = await tx
    .select()
    .from(community)
    .where(eq(community.id, communityId))
    .for("update");
  if (!row) throw fail(404, "community_not_found");
  return row;
}

async function roleOf(tx: Tx, communityId: string, userId: string): Promise<CommunityRole | null> {
  const [row] = await tx
    .select({ role: communityMember.role })
    .from(communityMember)
    .where(and(eq(communityMember.communityId, communityId), eq(communityMember.userId, userId)));
  return row?.role ?? null;
}

export async function createCommunity(userId: string, input: CommunityInput): Promise<string> {
  await checkInput(input);
  return await db.transaction(async (tx) => {
    // Sérialise les créations d'un même joueur pour que la limite tienne
    await tx.select({ id: user.id }).from(user).where(eq(user.id, userId)).for("update");
    const owned = await tx
      .select({ id: communityMember.communityId })
      .from(communityMember)
      .where(and(eq(communityMember.userId, userId), eq(communityMember.role, "owner")));
    if (owned.length >= COMMUNITY_LIMITS.owned) throw fail(409, "too_many_communities");
    const base = toSlug(input.name);
    const candidates = [
      ...(RESERVED.has(base) ? [] : [base]),
      `${base}-${randomBytes(3).toString("hex")}`,
    ];
    for (const slug of candidates) {
      const [row] = await tx
        .insert(community)
        .values({ ...input, slug, inviteToken: newToken() })
        .onConflictDoNothing()
        .returning({ id: community.id });
      if (!row) continue;
      await tx.insert(communityMember).values({ communityId: row.id, userId, role: "owner" });
      await createFirstChannel(tx, row.id);
      return slug;
    }
    throw fail(409, "community_name_taken");
  });
}

export async function updateCommunity(
  userId: string,
  slug: string,
  input: CommunityInput,
): Promise<void> {
  const { community: row } = await requireRole(userId, slug, isOwner);
  await checkInput(input);
  await db.update(community).set(input).where(eq(community.id, row.id));
  await announce(row.id);
}

export async function deleteCommunity(userId: string, slug: string): Promise<void> {
  const { community: row } = await requireRole(userId, slug, isOwner);
  const members = await memberIds(row.id);
  await db.transaction(async (tx) => {
    await lock(tx, row.id);
    await closeToMember(tx, row.id, null);
    await tx.delete(community).where(eq(community.id, row.id));
  });
  await publish(members, { type: "community", id: row.id });
  await refreshPlay(members);
}

export async function renewInvite(userId: string, slug: string): Promise<void> {
  const { community: row } = await requireRole(userId, slug, canModerate);
  await db.update(community).set({ inviteToken: newToken() }).where(eq(community.id, row.id));
  await announce(row.id);
}

/** Rejoint une communauté publique (`slug`) ou n'importe laquelle par son lien (`token`) */
export async function joinCommunity(
  userId: string,
  by: { slug: string } | { token: string },
): Promise<string> {
  const joined = await db.transaction(async (tx) => {
    // Verrou : deux joueurs ne peuvent pas prendre ensemble la dernière place
    const [row] = await tx
      .select()
      .from(community)
      .where(
        and(
          "token" in by
            ? eq(community.inviteToken, by.token)
            : and(eq(community.slug, by.slug), eq(community.visibility, "public")),
          isNull(community.suspendedAt),
        ),
      )
      .for("update");
    if (!row) throw fail(404, "community_not_found");
    const [banned] = await tx
      .select({ userId: communityBan.userId })
      .from(communityBan)
      .where(and(eq(communityBan.communityId, row.id), eq(communityBan.userId, userId)));
    if (banned) throw fail(404, "community_not_found");
    if (await roleOf(tx, row.id, userId)) return { row, added: false };
    const count = await tx.$count(communityMember, eq(communityMember.communityId, row.id));
    if (count >= COMMUNITY_LIMITS.members) throw fail(409, "community_full");
    await tx.insert(communityMember).values({ communityId: row.id, userId });
    await openToMember(tx, row.id, userId);
    return { row, added: true };
  });
  if (joined.added) {
    await announce(joined.row.id);
    await refreshPlay([userId]);
  }
  return joined.row.slug;
}

export async function leaveCommunity(userId: string, slug: string): Promise<void> {
  const { community: row } = await requireRole(userId, slug);
  await db.transaction(async (tx) => {
    await lock(tx, row.id);
    if ((await roleOf(tx, row.id, userId)) === "owner") throw fail(409, "community_owner_leaves");
    await tx
      .delete(communityMember)
      .where(and(eq(communityMember.communityId, row.id), eq(communityMember.userId, userId)));
    await closeToMember(tx, row.id, userId);
  });
  await announce(row.id, [userId]);
  await refreshPlay([userId, ...(await memberIds(row.id))]);
}

export async function saveMembership(
  userId: string,
  slug: string,
  changes: { showPresence?: boolean; notify?: CommunityNotify },
): Promise<void> {
  const { community: row } = await requireRole(userId, slug);
  await db
    .update(communityMember)
    .set(changes)
    .where(and(eq(communityMember.communityId, row.id), eq(communityMember.userId, userId)));
  await announce(row.id);
}

/** Exclut un membre ; `ban` l'empêche de revenir */
export async function removeMember(
  actorId: string,
  slug: string,
  targetId: string,
  ban: boolean,
): Promise<void> {
  const { community: row } = await requireRole(actorId, slug, canModerate);
  await db.transaction(async (tx) => {
    await lock(tx, row.id);
    const actor = await roleOf(tx, row.id, actorId);
    const target = await roleOf(tx, row.id, targetId);
    if (!target) throw fail(404, "player_not_found");
    if (!actor || !canRemove(actor, target)) throw fail(403, "community_forbidden");
    await tx
      .delete(communityMember)
      .where(and(eq(communityMember.communityId, row.id), eq(communityMember.userId, targetId)));
    await closeToMember(tx, row.id, targetId);
    if (ban) {
      await tx
        .insert(communityBan)
        .values({ communityId: row.id, userId: targetId, bannedBy: actorId })
        .onConflictDoNothing();
    }
  });
  await announce(row.id, [targetId]);
  await refreshPlay([targetId, ...(await memberIds(row.id))]);
}

export async function listBans(userId: string, slug: string): Promise<PlayerCard[]> {
  const { community: row } = await requireRole(userId, slug, canModerate);
  const rows = await db
    .select(playerColumns)
    .from(communityBan)
    .innerJoin(user, eq(user.id, communityBan.userId))
    .where(eq(communityBan.communityId, row.id))
    .orderBy(desc(communityBan.createdAt));
  return rows.map(toPlayerCard);
}

export async function unban(userId: string, slug: string, targetId: string): Promise<void> {
  const { community: row } = await requireRole(userId, slug, canModerate);
  await db
    .delete(communityBan)
    .where(and(eq(communityBan.communityId, row.id), eq(communityBan.userId, targetId)));
}

/** Nomme un modérateur, le retire, ou cède la communauté (`owner`) */
export async function setRole(
  ownerId: string,
  slug: string,
  targetId: string,
  role: CommunityRole,
): Promise<void> {
  const { community: row } = await requireRole(ownerId, slug, isOwner);
  await db.transaction(async (tx) => {
    await lock(tx, row.id);
    if ((await roleOf(tx, row.id, ownerId)) !== "owner") throw fail(403, "community_forbidden");
    if (targetId === ownerId || !(await roleOf(tx, row.id, targetId)))
      throw fail(404, "player_not_found");
    const change = async (userId: string, next: CommunityRole) =>
      await tx
        .update(communityMember)
        .set({ role: next })
        .where(and(eq(communityMember.communityId, row.id), eq(communityMember.userId, userId)));
    // Un seul propriétaire à la fois : l'ancien cède d'abord sa place
    if (role === "owner") await change(ownerId, "moderator");
    await change(targetId, role);
  });
  await announce(row.id);
}

/** Invite des amis : ils reçoivent une notification avec le lien de la communauté */
export async function inviteFriends(
  userId: string,
  slug: string,
  friendIds: string[],
): Promise<void> {
  const { community: row } = await requireRole(userId, slug);
  const wanted = new Set(friendIds);
  const friends = (await getFriendIds(userId)).filter((id) => wanted.has(id));
  if (!friends.length) throw fail(400, "no_recipients");
  const [members, bans, pending] = await Promise.all([
    memberIds(row.id),
    db
      .select({ userId: communityBan.userId })
      .from(communityBan)
      .where(eq(communityBan.communityId, row.id)),
    // Une invitation non lue suffit
    db
      .select({ userId: notification.userId })
      .from(notification)
      .where(
        and(
          inArray(notification.userId, friends),
          eq(notification.type, "community_invite"),
          eq(notification.actorId, userId),
          isNull(notification.readAt),
          sql`${notification.data}->>'communityToken' = ${row.inviteToken}`,
        ),
      ),
  ]);
  const skipped = new Set([...members, ...[...bans, ...pending].map((item) => item.userId)]);
  await notify({
    userIds: friends.filter((id) => !skipped.has(id)),
    type: "community_invite",
    actorId: userId,
    data: { communityToken: row.inviteToken, title: row.name },
  });
}

async function toCards(rows: CommunityRow[], viewerId?: string): Promise<CommunityCard[]> {
  if (!rows.length) return [];
  const ids = rows.map((row) => row.id);
  const gameIds = rows.flatMap((row) => (row.gameId ? [row.gameId] : []));
  const [members, games] = await Promise.all([
    db
      .select({ communityId: communityMember.communityId, count: sql<number>`count(*)::int` })
      .from(communityMember)
      .innerJoin(user, eq(user.id, communityMember.userId))
      .where(and(inArray(communityMember.communityId, ids), activeUser))
      .groupBy(communityMember.communityId),
    gameIds.length ? db.select().from(game).where(inArray(game.id, gameIds)) : [],
  ]);
  const roles = viewerId
    ? await db
        .select()
        .from(communityMember)
        .where(and(eq(communityMember.userId, viewerId), inArray(communityMember.communityId, ids)))
    : [];
  return rows.map((row) => {
    const linked = games.find((item) => item.id === row.gameId);
    return {
      slug: row.slug,
      name: row.name,
      description: row.description,
      visibility: row.visibility,
      game: linked ? toGameCard(linked) : null,
      members: members.find((item) => item.communityId === row.id)?.count ?? 0,
      role: roles.find((item) => item.communityId === row.id)?.role ?? null,
    };
  });
}

export async function listMyCommunities(userId: string): Promise<CommunityCard[]> {
  const rows = await db
    .select({ community })
    .from(communityMember)
    .innerJoin(community, eq(community.id, communityMember.communityId))
    .where(and(eq(communityMember.userId, userId), isNull(community.suspendedAt)))
    .orderBy(sql`lower(${community.name})`);
  return await toCards(
    rows.map((row) => row.community),
    userId,
  );
}

/** Communautés publiques, les plus peuplées d'abord */
export async function discoverCommunities(
  userId: string,
  filter: { q?: string; gameId?: number },
): Promise<CommunityCard[]> {
  const pattern = filter.q && `%${filter.q.replace(/[\\%_]/g, "\\$&")}%`;
  const banned = db
    .select({ one: sql`1` })
    .from(communityBan)
    .where(and(eq(communityBan.communityId, community.id), eq(communityBan.userId, userId)));
  const rows = await db
    .select({ community })
    .from(community)
    .innerJoin(communityMember, eq(communityMember.communityId, community.id))
    .where(
      and(
        eq(community.visibility, "public"),
        isNull(community.suspendedAt),
        notExists(banned),
        pattern ? ilike(community.name, pattern) : undefined,
        filter.gameId ? eq(community.gameId, filter.gameId) : undefined,
      ),
    )
    .groupBy(community.id)
    .orderBy(desc(sql`count(*)`), community.name)
    .limit(48);
  return await toCards(
    rows.map((row) => row.community),
    userId,
  );
}

/** Aperçu public d'un lien d'invitation : jamais la liste des membres */
export async function getCommunityPreview(
  token: string,
  viewerId?: string,
): Promise<CommunityPreview> {
  const [row] = await db
    .select()
    .from(community)
    .where(and(eq(community.inviteToken, token), isNull(community.suspendedAt)));
  if (!row) throw fail(404, "community_not_found");
  if (viewerId) {
    const [banned] = await db
      .select({ userId: communityBan.userId })
      .from(communityBan)
      .where(and(eq(communityBan.communityId, row.id), eq(communityBan.userId, viewerId)));
    if (banned) throw fail(404, "community_not_found");
  }
  return (await toCards([row], viewerId))[0]!;
}

/** Page d'une communauté. Un visiteur d'une communauté publique n'en voit que la présentation. */
export async function getCommunity(userId: string, slug: string): Promise<CommunityDTO> {
  const { community: row, member } = await findCommunity(userId, slug);
  const [card] = await toCards([row], userId);
  return {
    ...card!,
    id: row.id,
    membership: member && {
      inviteToken: row.inviteToken,
      showPresence: member.showPresence,
      notify: member.notify,
      people: await getCommunityMembers(userId, row.id),
      channels: await db
        .select({ id: channel.id, name: channel.name })
        .from(channel)
        .where(eq(channel.communityId, row.id))
        .orderBy(channel.createdAt),
    },
  };
}

/**
 * Le joueur supprime son compte : ses communautés passent au plus ancien modérateur, sinon au plus
 * ancien membre, et disparaissent sans personne. Renvoie les membres à prévenir par communauté.
 */
export async function handOverCommunities(tx: Tx, userId: string): Promise<Map<string, string[]>> {
  const affected = new Map<string, string[]>();
  const mine = await tx
    .select()
    .from(communityMember)
    .where(eq(communityMember.userId, userId))
    // Même ordre pour tous : deux suppressions simultanées ne se bloquent pas
    .orderBy(communityMember.communityId);
  for (const { communityId } of mine) {
    await lock(tx, communityId);
    const role = await roleOf(tx, communityId, userId);
    await tx
      .delete(communityMember)
      .where(and(eq(communityMember.communityId, communityId), eq(communityMember.userId, userId)));
    const others = await tx
      .select({ userId: communityMember.userId, suspendedAt: user.suspendedAt })
      .from(communityMember)
      .innerJoin(user, eq(user.id, communityMember.userId))
      .where(and(eq(communityMember.communityId, communityId), ne(communityMember.userId, userId)))
      .orderBy(
        sql`${user.suspendedAt} is not null`,
        sql`${communityMember.role} = 'moderator' desc`,
        communityMember.joinedAt,
      );
    affected.set(
      communityId,
      others.map((item) => item.userId),
    );
    if (role !== "owner") continue;
    const next = others[0];
    if (!next || next.suspendedAt) {
      await closeToMember(tx, communityId, null);
      await tx.delete(community).where(eq(community.id, communityId));
      continue;
    }
    await tx
      .update(communityMember)
      .set({ role: "owner" })
      .where(
        and(eq(communityMember.communityId, communityId), eq(communityMember.userId, next.userId)),
      );
  }
  return affected;
}
