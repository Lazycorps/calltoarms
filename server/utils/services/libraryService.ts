import { and, eq, gt, inArray, sql } from "drizzle-orm";
import {
  type AchievementHighlight,
  type CompareDTO,
  type GameFriendDTO,
  type LibraryEntry,
  type LibraryHubDTO,
  type LibraryStats,
  type LibraryTotals,
  type Platform,
  hasAllAchievements,
} from "../../../shared/types/api";
import { dayIn } from "../../../shared/utils/time";
import {
  finishedGame,
  game,
  platformAccount,
  playtimeDay,
  user,
  userGame,
} from "../../database/schema";
import { db } from "../drizzle";
import { fail } from "../errors";
import {
  getHighlights,
  getLastUnlocks,
  getProgressByGame,
  getProgressByPlayer,
} from "./achievementService";
import { forgetFinished, getFriendOwnerIds, getGame } from "./gameService";
import { type Owner, getPlayDays } from "./journalService";
import {
  announceLibrary,
  findLibraryOwner,
  getFriendsPresence,
  getOwnPresence,
  playerColumns,
  toGameCard,
  toPlayerCard,
} from "./visibilityService";
import { listShownCharacters } from "./wowService";

/** Bibliothèque toutes plateformes confondues ; l'accès est vérifié par l'appelant */
export async function getLibrary(userId: string): Promise<LibraryEntry[]> {
  const [rows, progress, finished, completed] = await Promise.all([
    db
      .select()
      .from(userGame)
      .innerJoin(game, eq(game.id, userGame.gameId))
      .where(eq(userGame.userId, userId)),
    getProgressByGame(userId),
    db.select().from(finishedGame).where(eq(finishedGame.userId, userId)),
    getLastUnlocks(userId, { completed: true }),
  ]);
  const finishedAt = new Map(finished.map((row) => [row.gameId, row.finishedAt.toISOString()]));
  const entries = new Map<number, LibraryEntry>();
  for (const { game: row, user_game: owned } of rows) {
    const entry = entries.get(row.id) ?? {
      ...toGameCard(row),
      playtimeMinutes: 0,
      recentMinutes: 0,
      lastPlayedAt: null,
      copies: [],
      finishedAt: finishedAt.get(row.id) ?? null,
      completedAt: completed.get(row.id)?.toISOString() ?? null,
      achievements: progress.get(row.id) ?? null,
    };
    entry.playtimeMinutes += owned.playtimeMinutes;
    entry.recentMinutes += owned.recentMinutes;
    entry.copies.push({
      platform: owned.platform,
      playtimeMinutes: owned.playtimeMinutes,
      manual: owned.manual,
      missing: owned.missingSince !== null,
    });
    const last = owned.lastPlayedAt?.toISOString() ?? null;
    if (last && (!entry.lastPlayedAt || last > entry.lastPlayedAt)) entry.lastPlayedAt = last;
    entries.set(row.id, entry);
  }
  return [...entries.values()].sort((a, b) => b.playtimeMinutes - a.playtimeMinutes);
}

function totals(library: LibraryEntry[]): LibraryTotals {
  return {
    games: library.length,
    playtimeMinutes: library.reduce((sum, entry) => sum + entry.playtimeMinutes, 0),
    unlocked: library.reduce((sum, entry) => sum + (entry.achievements?.unlocked ?? 0), 0),
    finished: library.filter(
      (entry) => entry.finishedAt !== null || hasAllAchievements(entry.achievements),
    ).length,
    completed: library.filter((entry) => hasAllAchievements(entry.achievements)).length,
  };
}

/** Succès d'un joueur avec leur jeu ; l'accès est vérifié par l'appelant */
export async function listHighlights(
  ...args: Parameters<typeof getHighlights>
): Promise<AchievementHighlight[]> {
  const rows = await getHighlights(...args);
  if (!rows.length) return [];
  const gameIds = [...new Set(rows.map((row) => row.gameId))];
  const games = await db.select().from(game).where(inArray(game.id, gameIds));
  const cards = new Map(games.map((row) => [row.id, toGameCard(row)]));
  return rows.map(({ gameId, unlockedAt, ...row }) => ({
    ...row,
    game: cards.get(gameId)!,
    unlockedAt: unlockedAt?.toISOString() ?? null,
  }));
}

/**
 * Temps joué en deux semaines. Steam donne ce chiffre ; ailleurs, il vient de l'historique, qui ne
 * commence qu'à la liaison du compte : `recentSince` le dit, plutôt que d'annoncer un faux total.
 */
async function getRecentPlaytime(
  owner: Owner,
): Promise<Pick<LibraryHubDTO, "recentMinutes" | "recentSince">> {
  const since = new Date(Date.now() - 14 * 86_400_000);
  const [reported, recorded, accounts] = await Promise.all([
    // Un jeu délaissé ne compte plus, même si sa dernière copie date d'un compte délié depuis
    db
      .select()
      .from(userGame)
      .where(and(eq(userGame.userId, owner.id), gt(userGame.lastPlayedAt, since))),
    db
      .select({
        gameId: playtimeDay.gameId,
        platform: playtimeDay.platform,
        minutes: sql<number>`sum(${playtimeDay.minutes})::int`,
      })
      .from(playtimeDay)
      .where(
        and(eq(playtimeDay.userId, owner.id), gt(playtimeDay.day, dayIn(since, owner.timezone))),
      )
      .groupBy(playtimeDay.gameId, playtimeDay.platform),
    db.select().from(platformAccount).where(eq(platformAccount.userId, owner.id)),
  ]);
  const minutes = new Map(recorded.map((row) => [`${row.platform}:${row.gameId}`, row.minutes]));
  for (const row of reported) {
    const key = `${row.platform}:${row.gameId}`;
    minutes.set(key, Math.max(minutes.get(key) ?? 0, row.recentMinutes));
  }
  const starts = accounts
    .filter(
      (account) =>
        account.platform !== "steam" &&
        // Blizzard ne donne aucun temps de jeu, même après la liaison
        account.platform !== "battlenet" &&
        account.createdAt > since &&
        reported.some((row) => row.platform === account.platform && !row.recentMinutes),
    )
    .map((account) => dayIn(account.createdAt, owner.timezone));
  return {
    recentMinutes: [...minutes.values()].reduce((sum, value) => sum + value, 0),
    recentSince: starts.sort().at(-1) ?? null,
  };
}

/** Espace dédié à la bibliothèque d'un joueur, pour lui-même ou un ami */
export async function getLibraryHub(viewerId: string, username: string): Promise<LibraryHubDTO> {
  const player = await findLibraryOwner(viewerId, { username });
  const isSelf = player.id === viewerId;
  const library = await getLibrary(player.id);
  const [stats, days, recent, wow, presence] = await Promise.all([
    getLibraryStats(player.id, isSelf, library),
    getPlayDays(player, 30),
    getRecentPlaytime(player),
    listShownCharacters(player.id),
    isSelf
      ? getOwnPresence(player.id)
      : getFriendsPresence(viewerId).then((all) => all.get(player.id) ?? null),
  ]);
  return {
    player: toPlayerCard(player),
    isSelf,
    presence,
    library,
    stats,
    ...recent,
    wow,
    days,
  };
}

/** Amis qui ont un jeu et montrent leur bibliothèque, les plus assidus d'abord */
export async function getGameFriends(viewerId: string, gameId: number): Promise<GameFriendDTO[]> {
  const ids = await getFriendOwnerIds(viewerId, gameId);
  if (!ids.length) return [];
  const [rows, progress] = await Promise.all([
    db
      .select({
        player: playerColumns,
        playtimeMinutes: sql<number>`sum(${userGame.playtimeMinutes})::int`,
      })
      .from(userGame)
      .innerJoin(user, eq(user.id, userGame.userId))
      .where(and(eq(userGame.gameId, gameId), inArray(userGame.userId, ids)))
      .groupBy(user.id),
    getProgressByPlayer(ids, gameId),
  ]);
  return rows
    .map(({ player, playtimeMinutes }) => ({
      ...toPlayerCard(player),
      playtimeMinutes,
      achievements: progress.get(player.id) ?? null,
    }))
    .sort((a, b) => b.playtimeMinutes - a.playtimeMinutes);
}

/** Chiffres d'un profil, tirés de sa bibliothèque ; l'accès est vérifié par l'appelant */
export async function getLibraryStats(
  userId: string,
  isSelf: boolean,
  library: LibraryEntry[],
): Promise<LibraryStats> {
  const [recent, rarest] = await Promise.all([
    listHighlights(userId, isSelf, "recent"),
    listHighlights(userId, isSelf, "rarest"),
  ]);
  const platforms = new Map<Platform, { games: number; playtimeMinutes: number }>();
  for (const copy of library.flatMap((entry) => entry.copies)) {
    const current = platforms.get(copy.platform) ?? { games: 0, playtimeMinutes: 0 };
    current.games++;
    current.playtimeMinutes += copy.playtimeMinutes;
    platforms.set(copy.platform, current);
  }
  return {
    ...totals(library),
    platforms: [...platforms]
      .map(([platform, values]) => ({ platform, ...values }))
      .sort((a, b) => b.playtimeMinutes - a.playtimeMinutes || b.games - a.games),
    recent,
    rarest,
  };
}

/** Compare `viewerId` à un ami qui montre sa bibliothèque : totaux et jeux en commun */
export async function compareLibraries(viewerId: string, username: string): Promise<CompareDTO> {
  const player = await findLibraryOwner(viewerId, { username });
  if (player.id === viewerId) throw fail(400, "self_request");
  const [mine, theirs] = await Promise.all([getLibrary(viewerId), getLibrary(player.id)]);
  const other = new Map(theirs.map((entry) => [entry.id, entry]));
  const side = ({ playtimeMinutes, achievements }: LibraryEntry) => ({
    playtimeMinutes,
    achievements,
  });
  return {
    player: toPlayerCard(player),
    mine: totals(mine),
    theirs: totals(theirs),
    games: mine
      .flatMap((entry) => {
        const match = other.get(entry.id);
        if (!match) return [];
        const { id, slug, name, coverUrl, releaseYear, maxPlayers } = entry;
        return [
          {
            game: { id, slug, name, coverUrl, releaseYear, maxPlayers },
            mine: side(entry),
            theirs: side(match),
          },
        ];
      })
      .sort(
        (a, b) =>
          b.mine.playtimeMinutes +
          b.theirs.playtimeMinutes -
          a.mine.playtimeMinutes -
          a.theirs.playtimeMinutes,
      ),
  };
}

/** Ajoute un jeu à la main, ou corrige un ajout précédent. Un jeu synchronisé n'est pas modifiable. */
export async function addManualGame(
  userId: string,
  input: { gameId: number; platform: Platform; playtimeMinutes: number },
): Promise<void> {
  await getGame({ id: input.gameId });
  const { playtimeMinutes } = input;
  const saved = await db
    .insert(userGame)
    .values({ userId, ...input, manual: true })
    .onConflictDoUpdate({
      target: [userGame.userId, userGame.gameId, userGame.platform],
      set: { playtimeMinutes },
      setWhere: eq(userGame.manual, true),
    })
    .returning({ gameId: userGame.gameId });
  if (!saved.length) throw fail(409, "game_already_synced");
}

export async function removeManualGame(
  userId: string,
  gameId: number,
  platform: Platform,
): Promise<void> {
  const removed = await db
    .delete(userGame)
    .where(
      and(
        eq(userGame.userId, userId),
        eq(userGame.gameId, gameId),
        eq(userGame.platform, platform),
        eq(userGame.manual, true),
      ),
    )
    .returning({ gameId: userGame.gameId });
  if (!removed.length) throw fail(404, "not_found");
  await forgetFinished(db, userId);
}

/** Marque un jeu de sa bibliothèque comme terminé, ou retire la marque */
export async function setFinished(
  userId: string,
  gameId: number,
  finished: boolean,
): Promise<void> {
  if (!finished) {
    await db
      .delete(finishedGame)
      .where(and(eq(finishedGame.userId, userId), eq(finishedGame.gameId, gameId)));
  } else {
    const copies = await db
      .select({ lastPlayedAt: userGame.lastPlayedAt })
      .from(userGame)
      .where(and(eq(userGame.userId, userId), eq(userGame.gameId, gameId)));
    if (!copies.length) throw fail(409, "game_not_in_library");
    // Le dernier succès date la fin mieux que la dernière partie, qui peut être une simple relance.
    // Sans date connue : aujourd'hui.
    const unlock = (await getLastUnlocks(userId, { gameId })).get(gameId)?.getTime();
    const last = unlock ?? Math.max(...copies.map((copy) => copy.lastPlayedAt?.getTime() ?? 0));
    await db
      .insert(finishedGame)
      .values({ userId, gameId, finishedAt: last ? new Date(last) : new Date() })
      .onConflictDoNothing();
  }
  await announceLibrary(userId);
}
