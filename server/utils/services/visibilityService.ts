import {
  type SQL,
  type SQLWrapper,
  and,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  ne,
  or,
  sql,
} from "drizzle-orm";
import type {
  ArrivalsDTO,
  CommunityLink,
  CommunityPerson,
  CommunityPlayersDTO,
  GameCard,
  PlayerCard,
  PresenceDTO,
  Relation,
} from "../../../shared/types/api";
import {
  block,
  channel,
  community,
  communityBan,
  communityMember,
  friendship,
  game,
  presence,
  user,
} from "../../database/schema";
import { type Tx, db } from "../drizzle";
import { fail } from "../errors";
import { publish } from "../realtime";

/**
 * Point de passage unique pour lire les données d'un autre joueur.
 * Règles : un blocage (dans un sens ou l'autre) ou une suspension rend le joueur introuvable ;
 * présence et bibliothèque ne sont visibles que des amis, selon ses réglages. Une communauté ne
 * montre à ses membres que la présence, et seulement si le joueur l'a accepté.
 */

/** Condition SQL : aucun blocage entre `viewerId` et le joueur de la colonne */
export function notBlockedWith(viewerId: string, column: SQLWrapper): SQL {
  return sql`not exists (select 1 from ${block} where
    (${block.blockerId} = ${viewerId} and ${block.blockedId} = ${column}) or
    (${block.blockerId} = ${column} and ${block.blockedId} = ${viewerId}))`;
}

/** Condition SQL : hors de tout groupe, ou dans une communauté non suspendue */
export function communityOpen(column: SQLWrapper): SQL {
  return sql`not exists (select 1 from ${community} where
    ${community.id} = ${column} and ${community.suspendedAt} is not null)`;
}

/** Condition SQL : compte inscrit et non suspendu */
export const activeUser = and(isNotNull(user.username), isNull(user.suspendedAt))!;

export function toPlayerCard(row: {
  id: string;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
}): PlayerCard {
  const username = row.username ?? "?";
  return {
    id: row.id,
    username,
    displayName: row.displayName || username,
    avatarUrl: row.avatarUrl,
  };
}

export const playerColumns = {
  id: user.id,
  username: user.username,
  displayName: user.displayName,
  avatarUrl: user.avatarUrl,
};

export function toGameCard(row: typeof game.$inferSelect): GameCard {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    coverUrl: row.coverUrl,
    releaseYear: row.releaseDate ? Number(row.releaseDate.slice(0, 4)) : null,
    maxPlayers: row.maxPlayers,
  };
}

/** Amis acceptés, non suspendus (bloquer quelqu'un supprime l'amitié) */
export async function getFriends(userId: string) {
  return await db
    .select({
      ...playerColumns,
      presenceVisibility: user.presenceVisibility,
      libraryVisibility: user.libraryVisibility,
    })
    .from(friendship)
    .innerJoin(
      user,
      sql`${user.id} = case when ${friendship.userAId} = ${userId} then ${friendship.userBId} else ${friendship.userAId} end`,
    )
    .where(
      and(
        eq(friendship.status, "accepted"),
        or(eq(friendship.userAId, userId), eq(friendship.userBId, userId)),
        activeUser,
      ),
    )
    .orderBy(sql`lower(${user.username})`);
}

export async function getFriendIds(userId: string): Promise<string[]> {
  return (await getFriends(userId)).map((friend) => friend.id);
}

/** Amis dont `viewerId` peut consulter la bibliothèque */
export async function getLibraryFriendIds(viewerId: string): Promise<string[]> {
  return (await getFriends(viewerId))
    .filter((friend) => friend.libraryVisibility === "friends")
    .map((friend) => friend.id);
}

export async function getRelation(viewerId: string, targetId: string): Promise<Relation> {
  if (viewerId === targetId) return "self";
  const [a, b] = viewerId < targetId ? [viewerId, targetId] : [targetId, viewerId];
  const [row] = await db
    .select()
    .from(friendship)
    .where(and(eq(friendship.userAId, a), eq(friendship.userBId, b)));
  if (!row) return "none";
  if (row.status === "accepted") return "friend";
  return row.requesterId === viewerId ? "outgoing" : "incoming";
}

/** Joueur visible par `viewerId` ; 404 s'il est inconnu, suspendu ou bloqué */
export async function findVisiblePlayer(
  viewerId: string,
  by: { id: string } | { username: string } | { friendCode: string },
) {
  const match =
    "id" in by
      ? eq(user.id, by.id)
      : "username" in by
        ? sql`lower(${user.username}) = ${by.username.toLowerCase()}`
        : eq(user.friendCode, by.friendCode);
  const [row] = await db
    .select()
    .from(user)
    .where(and(match, activeUser, notBlockedWith(viewerId, user.id)));
  if (!row) throw fail(404, "player_not_found");
  return row;
}

/** Un joueur montre-t-il ses jeux et ses succès à `viewerId` ? */
export function seesLibrary(relation: Relation, player: { libraryVisibility: string }): boolean {
  return relation === "self" || (relation === "friend" && player.libraryVisibility === "friends");
}

/** Joueur dont `viewerId` peut lire les jeux et les succès ; erreur sinon */
export async function findLibraryOwner(
  viewerId: string,
  by: { id: string } | { username: string },
) {
  const player = await findVisiblePlayer(viewerId, by);
  if (!seesLibrary(await getRelation(viewerId, player.id), player)) {
    throw fail(403, "library_hidden");
  }
  return player;
}

/** Signale au joueur, et aux amis qui peuvent la voir, que sa bibliothèque a changé */
export async function announceLibrary(userId: string): Promise<void> {
  const [row] = await db
    .select({ visibility: user.libraryVisibility })
    .from(user)
    .where(eq(user.id, userId));
  const friends = row?.visibility === "friends" ? await getFriendIds(userId) : [];
  await publish([userId, ...friends], { type: "library", id: userId });
}

/** Présences en cours, sans contrôle d'accès : réservé à ce service et au joueur lui-même */
async function currentPresences(userIds: string[]): Promise<Map<string, PresenceDTO>> {
  const result = new Map<string, PresenceDTO>();
  if (!userIds.length) return result;
  const rows = await db
    .select()
    .from(presence)
    .leftJoin(game, eq(game.id, presence.gameId))
    .where(and(inArray(presence.userId, userIds), gt(presence.expiresAt, new Date())));
  for (const row of rows) {
    // « En jeu » l'emporte sur « Dispo » si les deux existent
    if (result.get(row.presence.userId)?.state === "playing") continue;
    result.set(row.presence.userId, {
      state: row.presence.state,
      game: row.game ? toGameCard(row.game) : null,
      note: row.presence.note,
      startedAt: row.presence.startedAt.toISOString(),
      expiresAt: row.presence.expiresAt.toISOString(),
    });
  }
  return result;
}

export async function getOwnPresence(userId: string): Promise<PresenceDTO | null> {
  return (await currentPresences([userId])).get(userId) ?? null;
}

/** Présence des amis qui acceptent de la montrer */
export async function getFriendsPresence(viewerId: string): Promise<Map<string, PresenceDTO>> {
  const visible = (await getFriends(viewerId)).filter(
    (friend) => friend.presenceVisibility === "friends",
  );
  return await currentPresences(visible.map((friend) => friend.id));
}

/**
 * Prévient ceux qui peuvent voir la présence du joueur : amis, et membres des communautés où il
 * la montre. `always` : aussi quand il vient de la masquer, pour qu'elle disparaisse.
 */
export async function announcePresence(userId: string, always = false): Promise<void> {
  const [row] = await db
    .select({ visibility: user.presenceVisibility })
    .from(user)
    .where(eq(user.id, userId));
  const shown = always || row?.visibility === "friends";
  await publish([userId, ...(shown ? await getFriendIds(userId) : [])], {
    type: "presence",
    id: userId,
  });
  if (!shown) return;
  const shared = await db
    .select({ id: communityMember.communityId })
    .from(communityMember)
    .where(and(eq(communityMember.userId, userId), eq(communityMember.showPresence, true)));
  for (const { id } of shared) {
    const members = await db
      .select({ userId: communityMember.userId })
      .from(communityMember)
      .where(eq(communityMember.communityId, id));
    await publish(
      members.map((member) => member.userId),
      { type: "community", id },
    );
  }
}

/** Communauté visible par `viewerId` : membre, ou publique. 404 si suspendue, privée ou s'il est banni. */
export async function findCommunity(viewerId: string, slug: string) {
  const [row] = await db
    .select({ community, member: communityMember, ban: communityBan })
    .from(community)
    .leftJoin(
      communityMember,
      and(eq(communityMember.communityId, community.id), eq(communityMember.userId, viewerId)),
    )
    .leftJoin(
      communityBan,
      and(eq(communityBan.communityId, community.id), eq(communityBan.userId, viewerId)),
    )
    .where(and(eq(community.slug, slug), isNull(community.suspendedAt)));
  if (!row || row.ban || (!row.member && row.community.visibility !== "public")) {
    throw fail(404, "community_not_found");
  }
  return row;
}

/**
 * Membres à qui `viewerId` peut adresser un appel ou une session. Verrouille la communauté : un
 * départ ou une arrivée simultanés passent avant ou après, jamais entre les deux.
 */
export async function lockCommunityAudience(tx: Tx, viewerId: string, slug: string) {
  const [row] = await tx
    .select({ id: community.id, name: community.name })
    .from(community)
    .where(and(eq(community.slug, slug), isNull(community.suspendedAt)))
    .for("update");
  const members = row
    ? await tx
        .select({ id: user.id })
        .from(communityMember)
        .innerJoin(user, eq(user.id, communityMember.userId))
        .where(
          and(
            eq(communityMember.communityId, row.id),
            activeUser,
            notBlockedWith(viewerId, user.id),
          ),
        )
    : [];
  if (!row || !members.some((member) => member.id === viewerId)) {
    throw fail(404, "community_not_found");
  }
  return { ...row, members: members.map((member) => member.id).filter((id) => id !== viewerId) };
}

/** Salon d'une communauté dont `viewerId` est membre ; 404 sinon */
export async function findChannel(viewerId: string, channelId: string) {
  const [row] = await db
    .select({
      communityId: community.id,
      communityName: community.name,
      slug: community.slug,
      role: communityMember.role,
    })
    .from(channel)
    .innerJoin(community, eq(community.id, channel.communityId))
    .innerJoin(
      communityMember,
      and(eq(communityMember.communityId, community.id), eq(communityMember.userId, viewerId)),
    )
    .where(and(eq(channel.id, channelId), isNull(community.suspendedAt)));
  if (!row) throw fail(404, "channel_not_found");
  return row;
}

/** Autres membres qui peuvent lire les messages de `authorId` */
export async function getChannelAudience(authorId: string, communityId: string): Promise<string[]> {
  const rows = await db
    .select({ id: user.id })
    .from(communityMember)
    .innerJoin(user, eq(user.id, communityMember.userId))
    .where(
      and(
        eq(communityMember.communityId, communityId),
        activeUser,
        notBlockedWith(authorId, user.id),
      ),
    );
  return rows.map((row) => row.id).filter((id) => id !== authorId);
}

/** Nom des communautés dont `viewerId` est membre : un invité par lien ne le voit pas */
export async function getCommunityLinks(
  viewerId: string,
  ids: (string | null)[],
): Promise<Map<string | null, CommunityLink>> {
  const known = ids.filter((id) => id !== null);
  if (!known.length) return new Map();
  const rows = await db
    .select({ id: community.id, slug: community.slug, name: community.name })
    .from(community)
    .innerJoin(communityMember, eq(communityMember.communityId, community.id))
    .where(
      and(
        inArray(community.id, known),
        eq(communityMember.userId, viewerId),
        isNull(community.suspendedAt),
      ),
    );
  return new Map(rows.map(({ id, ...link }) => [id, link]));
}

/** Membres que `viewerId`, lui-même membre, peut voir ; l'appartenance est vérifiée par l'appelant */
export async function getCommunityMembers(
  viewerId: string,
  communityId: string,
): Promise<CommunityPerson[]> {
  const rows = await db
    .select({
      player: playerColumns,
      presenceVisibility: user.presenceVisibility,
      role: communityMember.role,
      showPresence: communityMember.showPresence,
    })
    .from(communityMember)
    .innerJoin(user, eq(user.id, communityMember.userId))
    .where(
      and(
        eq(communityMember.communityId, communityId),
        activeUser,
        notBlockedWith(viewerId, user.id),
      ),
    )
    .orderBy(
      sql`case ${communityMember.role} when 'owner' then 0 when 'moderator' then 1 else 2 end`,
      sql`lower(${user.username})`,
    );
  // Le réglage global « personne » l'emporte sur l'accord donné à la communauté
  const sharing = rows
    .filter((row) => row.showPresence && row.presenceVisibility === "friends")
    .map((row) => row.player.id);
  const [friends, shared] = await Promise.all([
    getFriendsPresence(viewerId),
    currentPresences([viewerId, ...sharing]),
  ]);
  return rows.map((row) => ({
    ...toPlayerCard(row.player),
    role: row.role,
    presence: shared.get(row.player.id) ?? friends.get(row.player.id) ?? null,
  }));
}

/** Joueurs arrivés depuis `since` dans les communautés de `viewerId`, les derniers d'abord */
export async function getCommunityArrivals(viewerId: string, since: Date): Promise<ArrivalsDTO[]> {
  const mine = db
    .select({ id: communityMember.communityId })
    .from(communityMember)
    .where(eq(communityMember.userId, viewerId));
  const rows = await db
    .select({
      id: community.id,
      slug: community.slug,
      name: community.name,
      game,
      player: playerColumns,
      at: communityMember.joinedAt,
    })
    .from(communityMember)
    .innerJoin(community, eq(community.id, communityMember.communityId))
    .innerJoin(user, eq(user.id, communityMember.userId))
    .leftJoin(game, eq(game.id, community.gameId))
    .where(
      and(
        inArray(community.id, mine),
        isNull(community.suspendedAt),
        gt(communityMember.joinedAt, since),
        // Le fondateur n'« arrive » pas : il a créé la communauté
        ne(communityMember.role, "owner"),
        ne(user.id, viewerId),
        activeUser,
        notBlockedWith(viewerId, user.id),
      ),
    )
    .orderBy(desc(communityMember.joinedAt))
    .limit(100);
  return [...Map.groupBy(rows, (row) => row.id).values()].map((group) => ({
    community: { slug: group[0]!.slug, name: group[0]!.name },
    game: group[0]!.game && toGameCard(group[0]!.game),
    players: group.map((row) => toPlayerCard(row.player)),
    at: group[0]!.at.toISOString(),
  }));
}

/** À quoi jouent en ce moment les autres membres de ses communautés, s'ils le montrent */
export async function getCommunityPlayers(viewerId: string): Promise<CommunityPlayersDTO[]> {
  const mine = await db
    .select({ id: community.id, slug: community.slug, name: community.name })
    .from(communityMember)
    .innerJoin(community, eq(community.id, communityMember.communityId))
    .where(and(eq(communityMember.userId, viewerId), isNull(community.suspendedAt)));
  const groups = await Promise.all(
    mine.map(async ({ id, ...link }) => {
      const playing = (await getCommunityMembers(viewerId, id)).filter(
        (person) =>
          person.id !== viewerId && person.presence?.state === "playing" && person.presence.game,
      );
      return [...Map.groupBy(playing, (person) => person.presence!.game!.id).values()].map(
        (players) => ({
          community: link,
          game: players[0]!.presence!.game!,
          players: players.map((person) => toPlayerCard(person)),
        }),
      );
    }),
  );
  return groups.flat().sort((a, b) => b.players.length - a.players.length);
}
