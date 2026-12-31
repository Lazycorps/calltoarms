import {
  type SQL,
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lt,
  max,
  or,
  sql,
} from "drizzle-orm";
import type {
  AchievementProgress,
  AchievementSetDTO,
  LinkedPlatform,
} from "../../../shared/types/api";
import {
  achievement,
  achievementSet,
  userAchievement,
  userAchievementSet,
} from "../../database/schema";
import { connectorFor } from "../../platforms";
import {
  PlatformAuthError,
  PlatformBusyError,
  type PlatformAchievement,
} from "../../platforms/types";
import { db } from "../drizzle";
import { enqueue } from "../jobs";
import { getAccess, recordFailure } from "./platformService";
import { announceLibrary, getLibraryFriendIds } from "./visibilityService";

/** Textes et rareté : relus chaque mois, au passage d'un joueur */
const REFRESH_MS = 30 * 86_400_000;

type SetRow = typeof achievementSet.$inferSelect;

/**
 * Tâche du worker : relit les succès des jeux auxquels le joueur a rejoué, les plus récents d'abord.
 * Avance par lots et se replanifie, pour ne pas bloquer les autres joueurs ni épuiser les quotas.
 */
export async function syncAchievements(userId: string, platform: LinkedPlatform): Promise<number> {
  const connector = connectorFor(platform);
  if (!connector?.configured()) return 0;
  const { size, pauseSeconds } = connector.achievementBatch;
  const due = await db
    .select({ set: achievementSet, mark: userAchievementSet.mark })
    .from(userAchievementSet)
    .innerJoin(achievementSet, eq(achievementSet.id, userAchievementSet.setId))
    .where(
      and(
        eq(userAchievementSet.userId, userId),
        eq(achievementSet.platform, platform),
        sql`${userAchievementSet.syncedMark} is distinct from ${userAchievementSet.mark}`,
        // Jeu connu pour n'avoir aucun succès : inutile d'interroger la plateforme
        or(
          gt(achievementSet.total, 0),
          isNull(achievementSet.refreshedAt),
          lt(achievementSet.refreshedAt, new Date(Date.now() - REFRESH_MS)),
        ),
      ),
    )
    .orderBy(sql`${userAchievementSet.lastPlayedAt} desc nulls last`)
    .limit(size);

  let done = 0;
  try {
    for (const { set, mark } of due) {
      // Relue à chaque jeu : le joueur a pu délier son compte, ou l'autorisation expirer
      const access = await getAccess(userId, platform);
      if (!access) return done;
      try {
        const stale = !set.refreshedAt || set.refreshedAt.getTime() < Date.now() - REFRESH_MS;
        let progress = await connector.fetchAchievements(access, set.externalId, stale);
        if (!progress) return done; // Succès privés
        if (!progress.definitions && (await hasUnknownKeys(set.id, progress.unlocked))) {
          // Succès ajoutés depuis, par une extension par exemple
          progress = (await connector.fetchAchievements(access, set.externalId, true)) ?? progress;
        }
        await saveProgress(userId, set, mark, progress);
        done++;
      } catch (error) {
        if (error instanceof PlatformBusyError || error instanceof PlatformAuthError) throw error;
        // Un jeu illisible n'arrête pas les autres ; il sera relu demain
        console.error(`[${platform}] succès de ${set.externalId}`, (error as Error).message);
      }
    }
  } catch (error) {
    // Saturation : la prochaine synchronisation reprendra où celle-ci s'est arrêtée
    if (error instanceof PlatformBusyError) return done;
    await recordFailure(userId, platform, error);
    return done;
  } finally {
    if (done) await announceLibrary(userId);
  }
  if (done && due.length === size) {
    await enqueue("achievement-sync", { userId, platform }, { startAfter: pauseSeconds });
  }
  return done;
}

async function hasUnknownKeys(setId: number, unlocked: { key: string }[]): Promise<boolean> {
  if (!unlocked.length) return false;
  const known = await db
    .select({ key: achievement.key })
    .from(achievement)
    .where(eq(achievement.setId, setId));
  const keys = new Set(known.map((row) => row.key));
  return unlocked.some((item) => !keys.has(item.key));
}

async function saveProgress(
  userId: string,
  set: SetRow,
  mark: string,
  progress: {
    definitions: PlatformAchievement[] | null;
    unlocked: { key: string; at: Date | null }[];
  },
): Promise<void> {
  const excluded = (name: string) => sql.raw(`excluded."${name}"`);
  await db.transaction(async (tx) => {
    // Le joueur a pu effacer ces données pendant la lecture
    const [mine] = await tx
      .select({ setId: userAchievementSet.setId })
      .from(userAchievementSet)
      .where(and(eq(userAchievementSet.userId, userId), eq(userAchievementSet.setId, set.id)))
      .for("update");
    if (!mine) return;
    if (progress.definitions) {
      if (progress.definitions.length) {
        await tx
          .insert(achievement)
          .values(
            progress.definitions.map((item, position) => ({ setId: set.id, position, ...item })),
          )
          .onConflictDoUpdate({
            target: [achievement.setId, achievement.key],
            set: {
              position: excluded("position"),
              name: excluded("name"),
              description: sql`coalesce(${excluded("description")}, ${achievement.description})`,
              iconUrl: excluded("iconUrl"),
              hidden: excluded("hidden"),
              rarity: excluded("rarity"),
              points: excluded("points"),
            },
          });
      }
      // Compté en base : une réponse incomplète ne fait pas disparaître de succès
      const total = await tx.$count(achievement, eq(achievement.setId, set.id));
      await tx
        .update(achievementSet)
        .set({ total, refreshedAt: new Date() })
        .where(eq(achievementSet.id, set.id));
    }
    const known = new Set(
      (
        await tx
          .select({ key: achievement.key })
          .from(achievement)
          .where(eq(achievement.setId, set.id))
      ).map((row) => row.key),
    );
    const rows = progress.unlocked
      .filter((item) => known.has(item.key))
      .map((item) => ({ userId, setId: set.id, key: item.key, unlockedAt: item.at }));
    if (rows.length) {
      await tx
        .insert(userAchievement)
        .values(rows)
        .onConflictDoUpdate({
          target: [userAchievement.userId, userAchievement.setId, userAchievement.key],
          set: {
            unlockedAt: sql`coalesce(${excluded("unlockedAt")}, ${userAchievement.unlockedAt})`,
          },
        });
    }
    const unlocked = await tx.$count(
      userAchievement,
      and(eq(userAchievement.userId, userId), eq(userAchievement.setId, set.id)),
    );
    await tx
      .update(userAchievementSet)
      .set({ unlocked, syncedMark: mark })
      .where(and(eq(userAchievementSet.userId, userId), eq(userAchievementSet.setId, set.id)));
  });
}

/** Dernier succès obtenu, par jeu ; avec `completed`, seulement sur les listes complètes */
export async function getLastUnlocks(
  userId: string,
  filter: { completed?: boolean; gameId?: number },
): Promise<Map<number, Date>> {
  const rows = await db
    .select({ gameId: achievementSet.gameId, at: max(userAchievement.unlockedAt) })
    .from(userAchievement)
    .innerJoin(achievementSet, eq(achievementSet.id, userAchievement.setId))
    .innerJoin(
      userAchievementSet,
      and(
        eq(userAchievementSet.setId, userAchievement.setId),
        eq(userAchievementSet.userId, userAchievement.userId),
      ),
    )
    .where(
      and(
        eq(userAchievement.userId, userId),
        filter.completed ? eq(userAchievementSet.unlocked, achievementSet.total) : undefined,
        filter.gameId ? eq(achievementSet.gameId, filter.gameId) : undefined,
      ),
    )
    .groupBy(achievementSet.gameId);
  return new Map(rows.flatMap((row) => (row.at ? [[row.gameId, row.at] as const] : [])));
}

interface ProgressRow extends AchievementProgress {
  key: string | number;
}
/** Sur plusieurs plateformes, le meilleur avancement est retenu (les listes diffèrent) */
function bestProgress<K extends ProgressRow["key"]>(rows: (ProgressRow & { key: K })[]) {
  const best = new Map<K, AchievementProgress>();
  for (const { key, unlocked, total } of rows) {
    const current = best.get(key);
    if (!current || unlocked / total > current.unlocked / current.total) {
      best.set(key, { unlocked, total });
    }
  }
  return best;
}

/** Avancement d'un joueur, par jeu */
export async function getProgressByGame(userId: string): Promise<Map<number, AchievementProgress>> {
  const rows = await db
    .select({
      key: achievementSet.gameId,
      unlocked: userAchievementSet.unlocked,
      total: achievementSet.total,
    })
    .from(userAchievementSet)
    .innerJoin(achievementSet, eq(achievementSet.id, userAchievementSet.setId))
    .where(and(eq(userAchievementSet.userId, userId), gt(achievementSet.total, 0)));
  return bestProgress(rows);
}

/** Avancement de plusieurs joueurs sur un jeu ; l'accès est vérifié par l'appelant */
export async function getProgressByPlayer(
  userIds: string[],
  gameId: number,
): Promise<Map<string, AchievementProgress>> {
  if (!userIds.length) return new Map();
  const rows = await db
    .select({
      key: userAchievementSet.userId,
      unlocked: userAchievementSet.unlocked,
      total: achievementSet.total,
    })
    .from(userAchievementSet)
    .innerJoin(achievementSet, eq(achievementSet.id, userAchievementSet.setId))
    .where(
      and(
        inArray(userAchievementSet.userId, userIds),
        eq(achievementSet.gameId, gameId),
        gt(achievementSet.total, 0),
      ),
    );
  return bestProgress(rows);
}

/**
 * Succès d'un jeu pour `viewerId`, comparés à ceux d'un ami le cas échéant, avec les amis qui ont
 * chacun d'eux. L'accès à l'ami est vérifié par l'appelant (`findLibraryOwner`).
 */
export async function getGameAchievements(
  viewerId: string,
  gameId: number,
  friendId: string | null,
): Promise<AchievementSetDTO[]> {
  const people = friendId ? [viewerId, friendId] : [viewerId];
  const progress = await db
    .select({ set: achievementSet, mine: userAchievementSet })
    .from(userAchievementSet)
    .innerJoin(achievementSet, eq(achievementSet.id, userAchievementSet.setId))
    .where(
      and(
        eq(achievementSet.gameId, gameId),
        gt(achievementSet.total, 0),
        inArray(userAchievementSet.userId, people),
      ),
    )
    .orderBy(achievementSet.platform, achievementSet.id);
  const sets = new Map(progress.map((row) => [row.set.id, row.set]));
  if (!sets.size) return [];
  const others = await getLibraryFriendIds(viewerId);
  const [items, unlocks] = await Promise.all([
    db
      .select()
      .from(achievement)
      .where(inArray(achievement.setId, [...sets.keys()]))
      .orderBy(asc(achievement.position)),
    db
      .select()
      .from(userAchievement)
      .where(
        and(
          inArray(userAchievement.setId, [...sets.keys()]),
          inArray(userAchievement.userId, [...people, ...others]),
        ),
      ),
  ]);
  const byAchievement = Map.groupBy(unlocks, (row) => `${row.setId}:${row.key}`);
  const unlocksOf = (setId: number, key: string) => byAchievement.get(`${setId}:${key}`) ?? [];
  return [...sets.values()].map((set) => {
    const progressOf = (userId: string | null) => {
      const row = progress.find((item) => item.set.id === set.id && item.mine.userId === userId);
      return row ? { unlocked: row.mine.unlocked, total: set.total } : null;
    };
    return {
      platform: set.platform,
      mine: progressOf(viewerId),
      friend: progressOf(friendId),
      achievements: items
        .filter((item) => item.setId === set.id)
        .map((item) => {
          const owners = unlocksOf(set.id, item.key);
          const unlock = owners.find((row) => row.userId === viewerId);
          // Même si l'ami l'a obtenu : ne pas dévoiler l'histoire
          const secret = item.hidden && !unlock;
          return {
            key: item.key,
            name: secret ? null : item.name,
            description: secret ? null : item.description,
            iconUrl: secret ? null : item.iconUrl,
            secret,
            rarity: item.rarity,
            points: item.points,
            unlocked: Boolean(unlock),
            unlockedAt: unlock?.unlockedAt?.toISOString() ?? null,
            ...(friendId ? { friendUnlocked: owners.some((row) => row.userId === friendId) } : {}),
            friends: others.filter((id) => owners.some((row) => row.userId === id)),
          };
        }),
    };
  });
}

/** Succès mis en avant sur un profil ; les secrets ne sont montrés qu'à leur propriétaire */
export async function getHighlights(
  userId: string,
  isSelf: boolean,
  by: "recent" | "rarest",
  page: { limit: number; offset: number } = { limit: 6, offset: 0 },
) {
  const conditions: (SQL | undefined)[] = [
    eq(userAchievement.userId, userId),
    isSelf ? undefined : eq(achievement.hidden, false),
    by === "rarest" ? gt(achievement.rarity, 0) : isNotNull(userAchievement.unlockedAt),
  ];
  return await db
    .select({
      gameId: achievementSet.gameId,
      platform: achievementSet.platform,
      name: achievement.name,
      description: achievement.description,
      iconUrl: achievement.iconUrl,
      rarity: achievement.rarity,
      unlockedAt: userAchievement.unlockedAt,
    })
    .from(userAchievement)
    .innerJoin(
      achievement,
      and(eq(achievement.setId, userAchievement.setId), eq(achievement.key, userAchievement.key)),
    )
    .innerJoin(achievementSet, eq(achievementSet.id, userAchievement.setId))
    .where(and(...conditions))
    .orderBy(
      by === "rarest" ? asc(achievement.rarity) : desc(userAchievement.unlockedAt),
      // Ordre stable d'une page à l'autre
      asc(achievement.setId),
      asc(achievement.position),
      asc(achievement.key),
    )
    .limit(page.limit)
    .offset(page.offset);
}
