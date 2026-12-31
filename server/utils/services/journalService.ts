import { and, asc, eq, gte, inArray, isNotNull, lt, sql } from "drizzle-orm";
import type { JournalEntry, JournalPage, PlayDay } from "../../../shared/types/api";
import { dayIn } from "../../../shared/utils/time";
import {
  achievement,
  achievementSet,
  finishedGame,
  game,
  playtimeDay,
  userAchievement,
  userAchievementSet,
} from "../../database/schema";
import { db } from "../drizzle";
import { toGameCard } from "./visibilityService";

/** Jours affichés à la fois dans le journal */
const PAGE_DAYS = 6;
/** Succès détaillés par jeu et par jour ; au-delà, seul le nombre est donné */
const MAX_DETAILS = 6;

export interface Owner {
  id: string;
  timezone: string;
}

/** Temps joué par jour sur les `length` derniers jours, jours vides compris */
export async function getPlayDays(owner: Owner, length: number): Promise<PlayDay[]> {
  const days = Array.from({ length }, (_, index) =>
    dayIn(new Date(Date.now() - (length - 1 - index) * 86_400_000), owner.timezone),
  );
  const rows = await db
    .select({ day: playtimeDay.day, minutes: sql<number>`sum(${playtimeDay.minutes})::int` })
    .from(playtimeDay)
    .where(and(eq(playtimeDay.userId, owner.id), gte(playtimeDay.day, days[0]!)))
    .groupBy(playtimeDay.day);
  const minutes = new Map(rows.map((row) => [row.day, row.minutes]));
  return days.map((day) => ({ day, minutes: minutes.get(day) ?? 0 }));
}

/**
 * Progression d'un joueur, jour par jour : temps joué et succès obtenus, par jeu. Les jours sont ceux
 * de son fuseau. `gameId` : un seul jeu. L'accès est vérifié par l'appelant (`findLibraryOwner`).
 */
export async function getJournal(
  owner: Owner,
  isSelf: boolean,
  before: string | null,
  gameId?: number,
): Promise<JournalPage> {
  // En sous-requête : le fuseau est un paramètre, qui ne doit apparaître qu'une fois
  const unlocks = db
    .select({
      setId: userAchievement.setId,
      key: userAchievement.key,
      unlockedAt: userAchievement.unlockedAt,
      day: sql<string>`(${userAchievement.unlockedAt} at time zone ${owner.timezone})::date::text`.as(
        "unlock_day",
      ),
    })
    .from(userAchievement)
    .innerJoin(achievementSet, eq(achievementSet.id, userAchievement.setId))
    .where(
      and(
        eq(userAchievement.userId, owner.id),
        isNotNull(userAchievement.unlockedAt),
        gameId ? eq(achievementSet.gameId, gameId) : undefined,
      ),
    )
    .as("unlocks");
  const finishes = db
    .select({
      gameId: finishedGame.gameId,
      day: sql<string>`(${finishedGame.finishedAt} at time zone ${owner.timezone})::date::text`.as(
        "finish_day",
      ),
    })
    .from(finishedGame)
    .where(
      and(eq(finishedGame.userId, owner.id), gameId ? eq(finishedGame.gameId, gameId) : undefined),
    )
    .as("finishes");
  const ownPlay = and(
    eq(playtimeDay.userId, owner.id),
    gameId ? eq(playtimeDay.gameId, gameId) : undefined,
  );
  const older = before ?? "9999-12-31";
  const [unlockDays, playDays, finishDays] = await Promise.all([
    db
      .selectDistinct({ day: unlocks.day })
      .from(unlocks)
      .where(lt(unlocks.day, older))
      .orderBy(sql`1 desc`)
      .limit(PAGE_DAYS + 1),
    db
      .selectDistinct({ day: playtimeDay.day })
      .from(playtimeDay)
      .where(and(ownPlay, lt(playtimeDay.day, older)))
      .orderBy(sql`1 desc`)
      .limit(PAGE_DAYS + 1),
    db
      .selectDistinct({ day: finishes.day })
      .from(finishes)
      .where(lt(finishes.day, older))
      .orderBy(sql`1 desc`)
      .limit(PAGE_DAYS + 1),
  ]);
  const all = [...new Set([...unlockDays, ...playDays, ...finishDays].map((row) => row.day))]
    .sort()
    .reverse();
  const days = all.slice(0, PAGE_DAYS);
  if (!days.length) return { entries: [], before: null };

  const [played, unlocked, completed, finished] = await Promise.all([
    db
      .select({
        day: playtimeDay.day,
        gameId: playtimeDay.gameId,
        minutes: sql<number>`sum(${playtimeDay.minutes})::int`,
      })
      .from(playtimeDay)
      .where(and(ownPlay, inArray(playtimeDay.day, days)))
      .groupBy(playtimeDay.day, playtimeDay.gameId),
    db
      .select({
        day: unlocks.day,
        gameId: achievementSet.gameId,
        setId: unlocks.setId,
        key: unlocks.key,
        name: achievement.name,
        iconUrl: achievement.iconUrl,
        rarity: achievement.rarity,
        hidden: achievement.hidden,
      })
      .from(unlocks)
      .innerJoin(
        achievement,
        and(eq(achievement.setId, unlocks.setId), eq(achievement.key, unlocks.key)),
      )
      .innerJoin(achievementSet, eq(achievementSet.id, unlocks.setId))
      .where(inArray(unlocks.day, days))
      // Les plus rares d'abord : ce sont eux que l'on détaille
      .orderBy(sql`${achievement.rarity} asc nulls last`, asc(achievement.position)),
    db
      .select({ setId: unlocks.setId, day: sql<string>`max(${unlocks.day})` })
      .from(unlocks)
      .innerJoin(
        userAchievementSet,
        and(eq(userAchievementSet.setId, unlocks.setId), eq(userAchievementSet.userId, owner.id)),
      )
      .innerJoin(
        achievementSet,
        and(
          eq(achievementSet.id, unlocks.setId),
          eq(achievementSet.total, userAchievementSet.unlocked),
        ),
      )
      .groupBy(unlocks.setId),
    db.select().from(finishes).where(inArray(finishes.day, days)),
  ]);
  const gameIds = [...new Set([...played, ...unlocked, ...finished].map((row) => row.gameId))];
  const games = await db.select().from(game).where(inArray(game.id, gameIds));
  const cards = new Map(games.map((row) => [row.id, toGameCard(row)]));
  const completedOn = new Map(completed.map((row) => [row.setId, row.day]));

  const entries = new Map<string, JournalEntry>();
  const entryOf = (day: string, gameId: number) => {
    const key = `${day}:${gameId}`;
    const entry = entries.get(key) ?? {
      day,
      game: cards.get(gameId)!,
      minutes: 0,
      unlocked: 0,
      finished: false,
      completed: false,
      achievements: [],
    };
    entries.set(key, entry);
    return entry;
  };
  for (const row of played) entryOf(row.day, row.gameId).minutes = row.minutes;
  for (const row of finished) entryOf(row.day, row.gameId).finished = true;
  for (const row of unlocked) {
    const entry = entryOf(row.day, row.gameId);
    entry.unlocked++;
    if (completedOn.get(row.setId) === row.day) entry.completed = true;
    // Un succès secret compte, mais son nom n'est montré qu'à son propriétaire
    if (entry.achievements.length < MAX_DETAILS && (isSelf || !row.hidden)) {
      const { setId, key, name, iconUrl, rarity } = row;
      entry.achievements.push({ key: `${setId}:${key}`, name, iconUrl, rarity });
    }
  }
  return {
    entries: [...entries.values()].sort(
      (a, b) => b.day.localeCompare(a.day) || b.minutes - a.minutes || b.unlocked - a.unlocked,
    ),
    before: all.length > PAGE_DAYS ? days.at(-1)! : null,
  };
}
