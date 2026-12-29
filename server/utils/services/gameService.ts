import {
  type SQL,
  and,
  countDistinct,
  desc,
  eq,
  gt,
  gte,
  ilike,
  inArray,
  isNull,
  ne,
  or,
  sql,
} from "drizzle-orm";
import type {
  GameCard,
  GameChoice,
  GameSuggestions,
  LibraryEntry,
} from "../../../shared/types/api";
import {
  call,
  game,
  gameExternalId,
  gameTrend,
  mute,
  playActivity,
  presence,
  session,
  userGame,
} from "../../database/schema";
import {
  type IgdbGame,
  fetchIgdbGames,
  fetchPopular,
  igdbConfigured,
  matchSteamApps,
  searchIgdb,
} from "../../platforms/igdb";
import { db } from "../drizzle";
import { fail } from "../errors";
import { getLibraryFriendIds, toGameCard } from "./visibilityService";

type GameRow = typeof game.$inferSelect;
/** Modes IGDB jouables à plusieurs : multijoueur, coop, MMO, battle royale */
const MULTIPLAYER_MODES = new Set([2, 3, 5, 6]);

function toRow(source: IgdbGame): typeof game.$inferInsert {
  const limits = (source.multiplayer_modes ?? []).flatMap((mode) => [
    mode.onlinemax ?? 0,
    mode.onlinecoopmax ?? 0,
  ]);
  const max = Math.max(0, ...limits);
  return {
    igdbId: source.id,
    slug: source.slug,
    name: source.name,
    summary: source.summary ?? null,
    coverUrl: source.cover?.image_id
      ? `https://images.igdb.com/igdb/image/upload/t_cover_big/${source.cover.image_id}.jpg`
      : null,
    releaseDate: source.first_release_date
      ? new Date(source.first_release_date * 1000).toISOString().slice(0, 10)
      : null,
    genres: (source.genres ?? []).map((genre) => genre.name),
    platforms: (source.platforms ?? []).map((item) => item.abbreviation || item.name),
    maxPlayers: max > 1 ? max : null,
    multiplayer: source.game_modes
      ? source.game_modes.some((mode) => MULTIPLAYER_MODES.has(mode))
      : null,
    popularity: source.total_rating_count ?? 0,
  };
}

/** Ajoute ou met à jour des fiches IGDB, dans l'ordre reçu */
export async function upsertIgdbGames(sources: IgdbGame[]): Promise<GameRow[]> {
  const unique = [...new Map(sources.map((source) => [source.id, source])).values()];
  if (!unique.length) return [];
  const values = unique.map(toRow);
  const taken = await db
    .select({ slug: game.slug, igdbId: game.igdbId })
    .from(game)
    .where(
      inArray(
        game.slug,
        values.map((value) => value.slug),
      ),
    );
  const owners = new Map(taken.map((row) => [row.slug, row.igdbId]));
  for (const value of values) {
    if (owners.has(value.slug) && owners.get(value.slug) !== value.igdbId) {
      value.slug = `${value.slug}-${value.igdbId}`;
    }
  }
  const excluded = (name: string) => sql.raw(`excluded."${name}"`);
  const rows = await db
    .insert(game)
    .values(values)
    .onConflictDoUpdate({
      target: game.igdbId,
      // Le slug reste stable : il figure dans des liens partagés
      set: {
        name: excluded("name"),
        summary: excluded("summary"),
        coverUrl: excluded("coverUrl"),
        releaseDate: excluded("releaseDate"),
        genres: excluded("genres"),
        platforms: excluded("platforms"),
        maxPlayers: excluded("maxPlayers"),
        multiplayer: excluded("multiplayer"),
        popularity: excluded("popularity"),
        updatedAt: new Date(),
      },
    })
    .returning();
  const byIgdb = new Map(rows.map((row) => [row.igdbId, row]));
  return unique.map((source) => byIgdb.get(source.id)!).filter(Boolean);
}

/** Ajoute l'indication de possession : elle informe, elle ne filtre jamais */
async function toChoices(viewerId: string, rows: GameRow[]): Promise<GameChoice[]> {
  if (!rows.length) return [];
  const friends = await getLibraryFriendIds(viewerId);
  const owners = await db
    .selectDistinct({ gameId: userGame.gameId, userId: userGame.userId })
    .from(userGame)
    .where(
      and(
        inArray(
          userGame.gameId,
          rows.map((row) => row.id),
        ),
        inArray(userGame.userId, [viewerId, ...friends]),
      ),
    );
  return rows.map((row) => {
    const mine = owners.filter((owner) => owner.gameId === row.id);
    const owned = mine.some((owner) => owner.userId === viewerId);
    return { ...toGameCard(row), owned, friendsOwning: mine.length - (owned ? 1 : 0) };
  });
}

/** Recherches IGDB récentes : une frappe répétée ne coûte pas un nouvel appel */
const recentSearches = new Map<string, number>();
const SEARCH_CACHE_MS = 60 * 60_000;

async function importSearch(text: string): Promise<GameRow[]> {
  const key = text.toLowerCase();
  if (!igdbConfigured() || (recentSearches.get(key) ?? 0) > Date.now() - SEARCH_CACHE_MS) return [];
  try {
    const rows = await upsertIgdbGames(await searchIgdb(text));
    if (recentSearches.size > 5000) recentSearches.clear();
    recentSearches.set(key, Date.now());
    return rows;
  } catch (error) {
    // IGDB indisponible : la recherche locale continue de fonctionner
    console.error("[igdb] recherche", error);
    return [];
  }
}

/**
 * Recherche dans tout le catalogue, que le joueur possède le jeu ou non :
 * base locale et IGDB, dont les résultats sont enregistrés au passage.
 */
export async function searchGames(viewerId: string, text: string): Promise<GameChoice[]> {
  const remote = await importSearch(text);
  const words = text
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => `%${word.replaceAll(/[\\%_]/g, String.raw`\$&`)}%`);
  const local = await db
    .select()
    .from(game)
    .where(and(...words.map((word) => ilike(game.name, word))))
    .orderBy(
      sql`lower(${game.name}) = ${text.toLowerCase()} desc`,
      sql`starts_with(lower(${game.name}), ${text.toLowerCase()}) desc`,
      desc(game.popularity),
      game.name,
    )
    .limit(25);
  // IGDB retrouve aussi par nom alternatif (« LoL ») : ses résultats complètent les nôtres
  const merged = new Map([...local, ...remote].map((row) => [row.id, row]));
  return await toChoices(viewerId, [...merged.values()].slice(0, 30));
}

async function trendingRows(limit: number): Promise<GameRow[]> {
  const rows = await db
    .select({ game })
    .from(gameTrend)
    .innerJoin(game, eq(game.id, gameTrend.gameId))
    .orderBy(gameTrend.rank)
    .limit(limit);
  return rows.map((row) => row.game);
}

export async function getTrending(limit = 24): Promise<GameCard[]> {
  return (await trendingRows(limit)).map(toGameCard);
}

export async function getTrendingChoices(viewerId: string, limit = 24): Promise<GameChoice[]> {
  return await toChoices(viewerId, await trendingRows(limit));
}

/** Contenu du sélecteur avant toute saisie */
export async function getSuggestions(viewerId: string): Promise<GameSuggestions> {
  const [recentCalls, played, library, trending] = await Promise.all([
    db
      .select({
        gameId: call.gameId,
        at: sql<Date>`max(${call.createdAt})`.mapWith(call.createdAt),
      })
      .from(call)
      .where(eq(call.hostId, viewerId))
      .groupBy(call.gameId),
    db
      .select({
        gameId: playActivity.gameId,
        at: sql<Date>`max(${playActivity.startedAt})`.mapWith(playActivity.startedAt),
      })
      .from(playActivity)
      .where(eq(playActivity.userId, viewerId))
      .groupBy(playActivity.gameId),
    db
      .select({ game })
      .from(userGame)
      .innerJoin(game, eq(game.id, userGame.gameId))
      .where(eq(userGame.userId, viewerId))
      .orderBy(desc(userGame.recentMinutes), desc(userGame.playtimeMinutes))
      .limit(12),
    trendingRows(12),
  ]);
  const latest = new Map<number, number>();
  for (const { gameId, at } of [...recentCalls, ...played]) {
    latest.set(gameId, Math.max(latest.get(gameId) ?? 0, at.getTime()));
  }
  const recentIds = [...latest]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([id]) => id);
  const recentRows = recentIds.length
    ? await db.select().from(game).where(inArray(game.id, recentIds))
    : [];
  recentRows.sort((a, b) => recentIds.indexOf(a.id) - recentIds.indexOf(b.id));
  const libraryRows = [...new Map(library.map((row) => [row.game.id, row.game])).values()];
  const [recent, libraryChoices, trendingChoices] = await Promise.all([
    toChoices(viewerId, recentRows),
    toChoices(viewerId, libraryRows),
    toChoices(viewerId, trending),
  ]);
  return { recent, library: libraryChoices, trending: trendingChoices };
}

export async function getGame(by: { id: number } | { slug: string }): Promise<GameRow> {
  const [row] = await db
    .select()
    .from(game)
    .where("id" in by ? eq(game.id, by.id) : eq(game.slug, by.slug));
  if (!row) throw fail(404, "game_not_found");
  return row;
}

export async function getGameChoice(viewerId: string, row: GameRow): Promise<GameChoice> {
  return (await toChoices(viewerId, [row]))[0]!;
}

/** Amis qui possèdent le jeu et montrent leur bibliothèque */
export async function getFriendOwnerIds(viewerId: string, gameId: number): Promise<string[]> {
  const friends = await getLibraryFriendIds(viewerId);
  if (!friends.length) return [];
  const rows = await db
    .selectDistinct({ userId: userGame.userId })
    .from(userGame)
    .where(and(eq(userGame.gameId, gameId), inArray(userGame.userId, friends)));
  return rows.map((row) => row.userId);
}

/** Bibliothèque toutes plateformes confondues ; l'accès est vérifié par l'appelant */
export async function getLibrary(userId: string): Promise<LibraryEntry[]> {
  const rows = await db
    .select()
    .from(userGame)
    .innerJoin(game, eq(game.id, userGame.gameId))
    .where(eq(userGame.userId, userId));
  const entries = new Map<number, LibraryEntry>();
  for (const { game: row, user_game: owned } of rows) {
    const entry = entries.get(row.id) ?? {
      ...toGameCard(row),
      playtimeMinutes: 0,
      recentMinutes: 0,
      lastPlayedAt: null,
      platforms: [],
    };
    entry.playtimeMinutes += owned.playtimeMinutes;
    entry.recentMinutes += owned.recentMinutes;
    entry.platforms.push(owned.platform);
    const last = owned.lastPlayedAt?.toISOString() ?? null;
    if (last && (!entry.lastPlayedAt || last > entry.lastPlayedAt)) entry.lastPlayedAt = last;
    entries.set(row.id, entry);
  }
  return [...entries.values()].sort((a, b) => b.playtimeMinutes - a.playtimeMinutes);
}

/** Jeux possédés par tout le groupe et jouables à ce nombre */
export async function getCommonGames(viewerId: string, friendIds: string[]): Promise<GameCard[]> {
  const allowed = new Set(await getLibraryFriendIds(viewerId));
  const others = [...new Set(friendIds)].filter((id) => id !== viewerId);
  if (others.some((id) => !allowed.has(id))) throw fail(403, "library_hidden");
  const group = [viewerId, ...others];
  const rows = await db
    .select({ game })
    .from(userGame)
    .innerJoin(game, eq(game.id, userGame.gameId))
    .where(
      and(
        inArray(userGame.userId, group),
        or(isNull(game.multiplayer), eq(game.multiplayer, true)),
        or(isNull(game.maxPlayers), gte(game.maxPlayers, group.length)),
      ),
    )
    .groupBy(game.id)
    .having(sql`count(distinct ${userGame.userId}) = ${group.length}`)
    .orderBy(desc(sql`sum(${userGame.playtimeMinutes})`))
    .limit(60);
  return rows.map((row) => toGameCard(row.game));
}

/** Fiches correspondant à des applications Steam ; crée une fiche provisoire si IGDB ne connaît pas */
export async function resolveSteamGames(
  apps: { externalId: string; name: string }[],
): Promise<Map<string, number>> {
  const resolved = new Map<string, number>();
  if (!apps.length) return resolved;
  const known = await db
    .select()
    .from(gameExternalId)
    .where(
      and(
        eq(gameExternalId.platform, "steam"),
        inArray(
          gameExternalId.externalId,
          apps.map((app) => app.externalId),
        ),
      ),
    );
  for (const row of known) resolved.set(row.externalId, row.gameId);
  const missing = apps.filter((app) => !resolved.has(app.externalId));
  if (!missing.length) return resolved;

  const matched = await matchOnIgdb(missing.map((app) => app.externalId));
  for (const app of missing) {
    let gameId = matched.get(app.externalId);
    if (!gameId) {
      const [row] = await db
        .insert(game)
        .values({
          slug: `steam-${app.externalId}`,
          name: app.name,
          coverUrl: `https://cdn.cloudflare.steamstatic.com/steam/apps/${app.externalId}/library_600x900.jpg`,
          platforms: ["PC"],
        })
        .onConflictDoUpdate({ target: game.slug, set: { name: app.name } })
        .returning({ id: game.id });
      gameId = row!.id;
    }
    await db
      .insert(gameExternalId)
      .values({ platform: "steam", externalId: app.externalId, gameId })
      .onConflictDoNothing();
    resolved.set(app.externalId, gameId);
  }
  return resolved;
}

async function matchOnIgdb(appIds: string[]): Promise<Map<string, number>> {
  const result = new Map<string, number>();
  if (!igdbConfigured() || !appIds.length) return result;
  try {
    const matches = await matchSteamApps(appIds);
    const rows = await upsertIgdbGames(await fetchIgdbGames([...new Set(matches.values())]));
    const ids = new Map(rows.map((row) => [row.igdbId, row.id]));
    for (const [appId, igdbId] of matches) {
      const id = ids.get(igdbId);
      if (id) result.set(appId, id);
    }
  } catch (error) {
    // Fiches provisoires en attendant : rematchGames les rattachera
    console.error("[igdb] rapprochement", error);
  }
  return result;
}

/** Remplace une fiche provisoire par la bonne, partout */
export async function mergeGames(fromId: number, toId: number): Promise<void> {
  if (fromId === toId) return;
  await db.transaction(async (tx) => {
    await tx.execute(sql`
      insert into ${userGame} ("userId", "gameId", "platform", "playtimeMinutes", "recentMinutes", "lastPlayedAt")
      select "userId", ${toId}, "platform", "playtimeMinutes", "recentMinutes", "lastPlayedAt"
      from ${userGame} where "gameId" = ${fromId}
      on conflict ("userId", "gameId", "platform") do update set
        "playtimeMinutes" = ${sql.raw('"user_game"."playtimeMinutes" + excluded."playtimeMinutes"')},
        "recentMinutes" = ${sql.raw('"user_game"."recentMinutes" + excluded."recentMinutes"')},
        "lastPlayedAt" = ${sql.raw('greatest("user_game"."lastPlayedAt", excluded."lastPlayedAt")')}`);
    await tx.execute(sql`
      insert into ${mute} ("userId", "gameId")
      select "userId", ${toId} from ${mute} where "gameId" = ${fromId}
      on conflict do nothing`);
    await tx.update(presence).set({ gameId: toId }).where(eq(presence.gameId, fromId));
    await tx.update(playActivity).set({ gameId: toId }).where(eq(playActivity.gameId, fromId));
    await tx.update(call).set({ gameId: toId }).where(eq(call.gameId, fromId));
    await tx.update(session).set({ gameId: toId }).where(eq(session.gameId, fromId));
    await tx.update(gameExternalId).set({ gameId: toId }).where(eq(gameExternalId.gameId, fromId));
    await tx.delete(game).where(eq(game.id, fromId));
  });
}

/** Tâche quotidienne : nouvelle tentative pour les fiches provisoires */
export async function rematchGames(): Promise<void> {
  const rows = await db
    .select({ gameId: game.id, externalId: gameExternalId.externalId })
    .from(game)
    .innerJoin(gameExternalId, eq(gameExternalId.gameId, game.id))
    .where(and(isNull(game.igdbId), eq(gameExternalId.platform, "steam")))
    .limit(2000);
  const matched = await matchOnIgdb(rows.map((row) => row.externalId));
  for (const row of rows) {
    const target = matched.get(row.externalId);
    if (target) await mergeGames(row.gameId, target);
  }
}

export async function listUnmatchedGames() {
  return await db
    .select({
      id: game.id,
      name: game.name,
      slug: game.slug,
      players: countDistinct(userGame.userId),
    })
    .from(game)
    .leftJoin(userGame, eq(userGame.gameId, game.id))
    .where(isNull(game.igdbId))
    .groupBy(game.id)
    .orderBy(desc(countDistinct(userGame.userId)), game.name)
    .limit(100);
}

/** Tâche quotidienne : popularité mondiale (IGDB) et activité des joueurs de Calltoarms */
export async function computeTrends(): Promise<number> {
  const week = new Date(Date.now() - 7 * 86_400_000);
  const scores = new Map<number, number>();
  const add = (gameId: number, score: number) =>
    scores.set(gameId, (scores.get(gameId) ?? 0) + score);

  if (igdbConfigured()) {
    try {
      const popular = await fetchPopular();
      const rows = await upsertIgdbGames(await fetchIgdbGames(popular.map((item) => item.gameId)));
      const ids = new Map(rows.map((row) => [row.igdbId, row.id]));
      for (const item of popular) {
        const id = ids.get(item.gameId);
        if (id) add(id, item.score);
      }
    } catch (error) {
      console.error("[igdb] tendances", error);
    }
  }
  const activity = async (rows: Promise<{ gameId: number; players: number }[]>) => {
    for (const row of await rows) add(row.gameId, Math.min(2, row.players / 10));
  };
  const players = (column: SQL) => sql<number>`count(distinct ${column})::int`;
  await activity(
    db
      .select({ gameId: playActivity.gameId, players: players(sql`${playActivity.userId}`) })
      .from(playActivity)
      .where(gt(playActivity.startedAt, week))
      .groupBy(playActivity.gameId),
  );
  await activity(
    db
      .select({ gameId: call.gameId, players: players(sql`${call.hostId}`) })
      .from(call)
      .where(gt(call.createdAt, week))
      .groupBy(call.gameId),
  );

  const ranked = [...scores].sort((a, b) => b[1] - a[1]).slice(0, 60);
  // Source en panne et aucune activité : garder le classement de la veille
  if (!ranked.length) return 0;
  await db.transaction(async (tx) => {
    await tx.delete(gameTrend).where(ne(gameTrend.rank, 0));
    await tx
      .insert(gameTrend)
      .values(ranked.map(([gameId, score], index) => ({ gameId, score, rank: index + 1 })));
  });
  return ranked.length;
}
