import { and, eq, gt, inArray, sql } from "drizzle-orm";
import type {
  FriendPlayDTO,
  FriendWeekDTO,
  GameCard,
  HomeActivityDTO,
  PlayerCard,
} from "../../../shared/types/api";
import { dayIn } from "../../../shared/utils/time";
import {
  achievement,
  achievementSet,
  finishedGame,
  game,
  playtimeDay,
  user,
  userAchievement,
  userGame,
} from "../../database/schema";
import { db } from "../drizzle";
import type { Owner } from "./journalService";
import {
  getCommunityArrivals,
  getCommunityPlayers,
  getLibraryFriendIds,
  playerColumns,
  toGameCard,
  toPlayerCard,
} from "./visibilityService";

const DAYS = 7;
const DAY_MS = 86_400_000;

/** Ce qu'un ami a fait sur un jeu pendant la semaine */
interface Play {
  userId: string;
  gameId: number;
  days: Set<string>;
  minutes: number;
  unlocked: number;
  /** Seulement s'il n'y en a qu'un et qu'il n'est pas secret */
  achievement: string | null;
  finished: boolean;
}

/** Accueil : la semaine des amis qui montrent leur bibliothèque, et la vie des communautés */
export async function getHomeActivity(viewer: Owner): Promise<HomeActivityDTO> {
  const days = Array.from({ length: DAYS }, (_, index) =>
    dayIn(new Date(Date.now() - (DAYS - 1 - index) * DAY_MS), viewer.timezone),
  );
  const [plays, last, arrivals, playing] = await Promise.all([
    getFriendPlays(viewer.id, days),
    getLastPlayed(viewer.id),
    getCommunityArrivals(viewer.id, new Date(Date.now() - DAYS * DAY_MS)),
    getCommunityPlayers(viewer.id),
  ]);
  return { days, ...plays, last, arrivals, playing };
}

async function getLastPlayed(userId: string): Promise<HomeActivityDTO["last"]> {
  const [row] = await db
    .select()
    .from(userGame)
    .innerJoin(game, eq(game.id, userGame.gameId))
    .where(eq(userGame.userId, userId))
    .orderBy(sql`${userGame.lastPlayedAt} desc nulls last`)
    .limit(1);
  const at = row?.user_game.lastPlayedAt;
  return row && at ? { game: toGameCard(row.game), at: at.toISOString() } : null;
}

async function getFriendPlays(
  viewerId: string,
  days: string[],
): Promise<Pick<HomeActivityDTO, "friends" | "plays">> {
  const ids = await getLibraryFriendIds(viewerId);
  if (!ids.length) return { friends: [], plays: [] };
  // Un jour de marge : le fuseau d'un ami peut différer du sien
  const since = new Date(Date.now() - (DAYS + 1) * DAY_MS);
  const [played, unlocked, finished, launched, people] = await Promise.all([
    db
      .select({
        userId: playtimeDay.userId,
        gameId: playtimeDay.gameId,
        day: playtimeDay.day,
        minutes: sql<number>`sum(${playtimeDay.minutes})::int`,
      })
      .from(playtimeDay)
      .where(and(inArray(playtimeDay.userId, ids), inArray(playtimeDay.day, days)))
      .groupBy(playtimeDay.userId, playtimeDay.gameId, playtimeDay.day),
    db
      .select({
        userId: userAchievement.userId,
        gameId: achievementSet.gameId,
        at: userAchievement.unlockedAt,
        timezone: user.timezone,
        name: achievement.name,
        hidden: achievement.hidden,
      })
      .from(userAchievement)
      .innerJoin(user, eq(user.id, userAchievement.userId))
      .innerJoin(achievementSet, eq(achievementSet.id, userAchievement.setId))
      .innerJoin(
        achievement,
        and(eq(achievement.setId, userAchievement.setId), eq(achievement.key, userAchievement.key)),
      )
      .where(and(inArray(userAchievement.userId, ids), gt(userAchievement.unlockedAt, since))),
    db
      .select({
        userId: finishedGame.userId,
        gameId: finishedGame.gameId,
        at: finishedGame.finishedAt,
        timezone: user.timezone,
      })
      .from(finishedGame)
      .innerJoin(user, eq(user.id, finishedGame.userId))
      .where(and(inArray(finishedGame.userId, ids), gt(finishedGame.finishedAt, since))),
    // Une plateforme qui vient d'être reliée n'a pas encore de temps par jour
    db
      .select({
        userId: userGame.userId,
        gameId: userGame.gameId,
        at: userGame.lastPlayedAt,
        timezone: user.timezone,
      })
      .from(userGame)
      .innerJoin(user, eq(user.id, userGame.userId))
      .where(and(inArray(userGame.userId, ids), gt(userGame.lastPlayedAt, since))),
    db.select(playerColumns).from(user).where(inArray(user.id, ids)),
  ]);

  const plays = new Map<string, Play>();
  const playOf = (userId: string, gameId: number, day: string): Play | null => {
    if (!days.includes(day)) return null;
    const key = `${userId}:${gameId}`;
    const play = plays.get(key) ?? {
      userId,
      gameId,
      days: new Set<string>(),
      minutes: 0,
      unlocked: 0,
      achievement: null,
      finished: false,
    };
    play.days.add(day);
    plays.set(key, play);
    return play;
  };
  for (const row of played) {
    const play = playOf(row.userId, row.gameId, row.day);
    if (play) play.minutes += row.minutes;
  }
  for (const row of launched) playOf(row.userId, row.gameId, dayIn(row.at!, row.timezone));
  for (const row of unlocked) {
    const play = playOf(row.userId, row.gameId, dayIn(row.at!, row.timezone));
    if (!play) continue;
    play.unlocked++;
    play.achievement = play.unlocked === 1 && !row.hidden ? row.name : null;
  }
  for (const row of finished) {
    const play = playOf(row.userId, row.gameId, dayIn(row.at, row.timezone));
    if (play) play.finished = true;
  }
  if (!plays.size) return { friends: [], plays: [] };

  const gameIds = [...new Set([...plays.values()].map((play) => play.gameId))];
  const [games, mine] = await Promise.all([
    db.select().from(game).where(inArray(game.id, gameIds)),
    db
      .select({
        gameId: userGame.gameId,
        minutes: sql<number>`sum(${userGame.playtimeMinutes})::int`,
      })
      .from(userGame)
      .where(and(eq(userGame.userId, viewerId), inArray(userGame.gameId, gameIds)))
      .groupBy(userGame.gameId),
  ]);
  const cards = new Map(games.map((row) => [row.id, toGameCard(row)]));
  const own = new Map(mine.map((row) => [row.gameId, row.minutes]));
  const players = new Map(people.map((row) => [row.id, toPlayerCard(row)]));
  const list = [...plays.values()];
  return {
    friends: toWeeks(list, days, players, cards),
    plays: list
      .map((play): FriendPlayDTO => ({
        player: players.get(play.userId)!,
        game: cards.get(play.gameId)!,
        day: [...play.days].sort().at(-1)!,
        minutes: play.minutes,
        unlocked: play.unlocked,
        achievement: play.achievement,
        finished: play.finished,
        mine: own.get(play.gameId) ?? null,
      }))
      .sort(
        (a, b) =>
          b.day.localeCompare(a.day) ||
          Number(b.finished) - Number(a.finished) ||
          b.minutes - a.minutes ||
          b.unlocked - a.unlocked,
      )
      .slice(0, 30),
  };
}

/** Une ligne par ami actif, les plus présents d'abord */
function toWeeks(
  plays: Play[],
  days: string[],
  players: Map<string, PlayerCard>,
  cards: Map<number, GameCard>,
): FriendWeekDTO[] {
  const active = (week: FriendWeekDTO) => week.days.filter((games) => games.length).length;
  return [...Map.groupBy(plays, (play) => play.userId)]
    .map(([userId, own]) => {
      const sorted = own.toSorted((a, b) => b.minutes - a.minutes || b.unlocked - a.unlocked);
      return {
        player: players.get(userId)!,
        minutes: own.reduce((sum, play) => sum + play.minutes, 0),
        unlocked: own.reduce((sum, play) => sum + play.unlocked, 0),
        finished: sorted.filter((play) => play.finished).map((play) => cards.get(play.gameId)!),
        days: days.map((day) =>
          sorted.filter((play) => play.days.has(day)).map((play) => cards.get(play.gameId)!),
        ),
      };
    })
    .sort((a, b) => active(b) - active(a) || b.minutes - a.minutes || b.unlocked - a.unlocked);
}
