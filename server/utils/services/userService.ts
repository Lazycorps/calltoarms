import { randomBytes } from "node:crypto";
import { and, eq, inArray, lt, or, isNull, sql } from "drizzle-orm";
import type { MeDTO } from "../../../shared/types/api";
import * as schema from "../../database/schema";
import type { AuthUser } from "../api";
import { db } from "../drizzle";
import { fail } from "../errors";
import type { LogtoIdentity } from "../logto";
import { publish } from "../realtime";
import { handOverCommunities } from "./communityService";
import { announcePresence, getFriendIds, getOwnPresence } from "./visibilityService";
import { purgeCharacters } from "./wowService";

const { user } = schema;
const newFriendCode = () => randomBytes(9).toString("base64url");

function isAdminSubject(subject: string): boolean {
  return (process.env.ADMIN_SUBJECTS ?? "")
    .split(",")
    .map((value) => value.trim())
    .includes(subject);
}

/** Compte Calltoarms de l'identité Logto, créé à la première connexion */
export async function resolveIdentity(identity: LogtoIdentity): Promise<AuthUser> {
  const role = isAdminSubject(identity.subject) ? "admin" : "user";
  const [row] = await db
    .insert(user)
    .values({
      authSubject: identity.subject,
      displayName: identity.name?.slice(0, 40),
      avatarUrl: identity.picture?.startsWith("https://") ? identity.picture : null,
      friendCode: newFriendCode(),
      role,
    })
    .onConflictDoUpdate({ target: user.authSubject, set: { role } })
    .returning();
  if (row!.suspendedAt) throw fail(403, "account_suspended");
  return row!;
}

export async function getSessionUser(userId: string, epoch: number): Promise<AuthUser | null> {
  const [row] = await db
    .select()
    .from(user)
    .where(and(eq(user.id, userId), eq(user.sessionEpoch, epoch), isNull(user.suspendedAt)));
  return row ?? null;
}

/** Marque le joueur comme actif ; au retour d'une absence, relit vite sa présence et celle de ses amis */
export async function touchLastSeen(current: AuthUser): Promise<void> {
  const now = Date.now();
  const last = current.lastSeenAt?.getTime() ?? 0;
  if (now - last < 60_000) return;
  await db
    .update(user)
    .set({ lastSeenAt: new Date(now) })
    .where(eq(user.id, current.id));
  if (now - last < 15 * 60_000) return;
  await db
    .update(schema.platformAccount)
    .set({ nextPresenceAt: new Date(now) })
    .where(
      and(
        inArray(schema.platformAccount.userId, [current.id, ...(await getFriendIds(current.id))]),
        sql`${schema.platformAccount.nextPresenceAt} > now() + interval '1 minute'`,
      ),
    );
}

export async function toMe(current: AuthUser): Promise<MeDTO> {
  return {
    id: current.id,
    username: current.username,
    displayName: current.displayName,
    avatarUrl: current.avatarUrl,
    bio: current.bio,
    timezone: current.timezone,
    presenceVisibility: current.presenceVisibility,
    libraryVisibility: current.libraryVisibility,
    discoverable: current.discoverable,
    friendCode: current.friendCode,
    role: current.role,
    presence: await getOwnPresence(current.id),
  };
}

export type ProfileChanges = Partial<
  Pick<
    AuthUser,
    | "username"
    | "displayName"
    | "bio"
    | "timezone"
    | "presenceVisibility"
    | "libraryVisibility"
    | "discoverable"
    | "termsAcceptedAt"
    | "ageConfirmedAt"
  >
>;

function isUniqueViolation(error: unknown): boolean {
  const cause = (error as { cause?: unknown }).cause ?? error;
  return (cause as { code?: string }).code === "23505";
}

export async function updateProfile(userId: string, changes: ProfileChanges): Promise<AuthUser> {
  try {
    const [row] = await db.update(user).set(changes).where(eq(user.id, userId)).returning();
    if (changes.presenceVisibility) await announcePresence(userId, true);
    return row!;
  } catch (error) {
    if (isUniqueViolation(error)) throw fail(409, "username_taken");
    throw error;
  }
}

export async function renewFriendCode(userId: string): Promise<string> {
  const friendCode = newFriendCode();
  await db.update(user).set({ friendCode }).where(eq(user.id, userId));
  return friendCode;
}

export async function revokeSessions(userId: string): Promise<void> {
  await db
    .update(user)
    .set({ sessionEpoch: sql`${user.sessionEpoch} + 1` })
    .where(eq(user.id, userId));
}

/** Toutes les données du joueur (droit d'accès et de portabilité) */
export async function exportUserData(current: AuthUser) {
  const id = current.id;
  const { sessionEpoch: _epoch, ...profile } = current;
  const pick = <T>(rows: Promise<T[]>) => rows;
  const [
    friendships,
    blocks,
    platforms,
    library,
    achievements,
    playtime,
    finished,
    activity,
    calls,
    callResponses,
    sessions,
    participations,
    votes,
    notifications,
    reports,
    communities,
    messages,
    reactions,
    wowCharacters,
  ] = await Promise.all([
    pick(
      db
        .select()
        .from(schema.friendship)
        .where(or(eq(schema.friendship.userAId, id), eq(schema.friendship.userBId, id))),
    ),
    pick(db.select().from(schema.block).where(eq(schema.block.blockerId, id))),
    db
      .select()
      .from(schema.platformAccount)
      .where(eq(schema.platformAccount.userId, id))
      // Les jetons ouvrent un compte extérieur : jamais dans un fichier téléchargé
      .then((rows) => rows.map(({ credentials: _credentials, ...row }) => row)),
    pick(
      db
        .select({ game: schema.game.name, entry: schema.userGame })
        .from(schema.userGame)
        .innerJoin(schema.game, eq(schema.game.id, schema.userGame.gameId))
        .where(eq(schema.userGame.userId, id)),
    ),
    pick(
      db
        .select({
          game: schema.game.name,
          platform: schema.achievementSet.platform,
          achievement: schema.achievement.name,
          unlockedAt: schema.userAchievement.unlockedAt,
        })
        .from(schema.userAchievement)
        .innerJoin(
          schema.achievement,
          and(
            eq(schema.achievement.setId, schema.userAchievement.setId),
            eq(schema.achievement.key, schema.userAchievement.key),
          ),
        )
        .innerJoin(
          schema.achievementSet,
          eq(schema.achievementSet.id, schema.userAchievement.setId),
        )
        .innerJoin(schema.game, eq(schema.game.id, schema.achievementSet.gameId))
        .where(eq(schema.userAchievement.userId, id)),
    ),
    pick(
      db
        .select({
          game: schema.game.name,
          platform: schema.playtimeDay.platform,
          day: schema.playtimeDay.day,
          minutes: schema.playtimeDay.minutes,
        })
        .from(schema.playtimeDay)
        .innerJoin(schema.game, eq(schema.game.id, schema.playtimeDay.gameId))
        .where(eq(schema.playtimeDay.userId, id)),
    ),
    pick(
      db
        .select({ game: schema.game.name, finishedAt: schema.finishedGame.finishedAt })
        .from(schema.finishedGame)
        .innerJoin(schema.game, eq(schema.game.id, schema.finishedGame.gameId))
        .where(eq(schema.finishedGame.userId, id)),
    ),
    pick(db.select().from(schema.playActivity).where(eq(schema.playActivity.userId, id))),
    pick(db.select().from(schema.call).where(eq(schema.call.hostId, id))),
    pick(db.select().from(schema.callRecipient).where(eq(schema.callRecipient.userId, id))),
    pick(db.select().from(schema.session).where(eq(schema.session.hostId, id))),
    pick(
      db.select().from(schema.sessionParticipant).where(eq(schema.sessionParticipant.userId, id)),
    ),
    pick(db.select().from(schema.sessionVote).where(eq(schema.sessionVote.userId, id))),
    pick(db.select().from(schema.notification).where(eq(schema.notification.userId, id))),
    // Sans la copie du texte, qui est celui d'un autre joueur, ni le nom du modérateur
    pick(
      db
        .select({
          kind: schema.report.kind,
          reason: schema.report.reason,
          details: schema.report.details,
          status: schema.report.status,
          createdAt: schema.report.createdAt,
        })
        .from(schema.report)
        .where(eq(schema.report.reporterId, id)),
    ),
    pick(
      db
        .select({
          community: schema.community.name,
          role: schema.communityMember.role,
          showPresence: schema.communityMember.showPresence,
          notify: schema.communityMember.notify,
          joinedAt: schema.communityMember.joinedAt,
        })
        .from(schema.communityMember)
        .innerJoin(schema.community, eq(schema.community.id, schema.communityMember.communityId))
        .where(eq(schema.communityMember.userId, id)),
    ),
    pick(
      db
        .select({
          community: schema.community.name,
          channel: schema.channel.name,
          content: schema.message.content,
          createdAt: schema.message.createdAt,
          editedAt: schema.message.editedAt,
          deletedAt: schema.message.deletedAt,
        })
        .from(schema.message)
        .innerJoin(schema.channel, eq(schema.channel.id, schema.message.channelId))
        .innerJoin(schema.community, eq(schema.community.id, schema.channel.communityId))
        .where(eq(schema.message.authorId, id))
        .orderBy(schema.message.id),
    ),
    pick(db.select().from(schema.messageReaction).where(eq(schema.messageReaction.userId, id))),
    pick(db.select().from(schema.wowCharacter).where(eq(schema.wowCharacter.userId, id))),
  ]);
  return {
    exportedAt: new Date().toISOString(),
    profile,
    friendships,
    blocks,
    platforms,
    library,
    achievements,
    playtime,
    finished,
    activity,
    calls,
    callResponses,
    sessions,
    participations,
    votes,
    notifications,
    reports,
    communities,
    messages,
    reactions,
    wowCharacters,
  };
}

/** Efface le compte Calltoarms (cascade). Le compte Logto, partagé, n'est pas touché. */
export async function deleteUser(userId: string): Promise<void> {
  const friends = await getFriendIds(userId);
  const communities = await db.transaction(async (tx) => {
    const affected = await handOverCommunities(tx, userId);
    await tx.delete(user).where(eq(user.id, userId));
    return affected;
  });
  await publish(friends, { type: "friends" });
  for (const [id, members] of communities) await publish(members, { type: "community", id });
}

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);

/** Durées de conservation annoncées dans la politique de confidentialité */
export async function purgeOldData(): Promise<void> {
  await db.delete(schema.notification).where(lt(schema.notification.createdAt, daysAgo(90)));
  await db.delete(schema.playActivity).where(lt(schema.playActivity.startedAt, daysAgo(365)));
  await db.delete(schema.presence).where(lt(schema.presence.expiresAt, daysAgo(1)));
  await db
    .delete(schema.call)
    .where(and(sql`${schema.call.status} <> 'open'`, lt(schema.call.createdAt, daysAgo(90))));
  // Gardés un temps pour juger un signalement, puis effacés pour de bon
  await db.delete(schema.message).where(lt(schema.message.deletedAt, daysAgo(30)));
  await db
    .update(schema.report)
    .set({ excerpt: null })
    .where(
      and(lt(schema.report.handledAt, daysAgo(30)), sql`${schema.report.excerpt} is not null`),
    );
  await db.delete(schema.psnLink).where(lt(schema.psnLink.createdAt, daysAgo(1)));
  await purgeCharacters();
  // Inscriptions jamais terminées
  await db.delete(user).where(and(isNull(user.username), lt(user.createdAt, daysAgo(30))));
}
