import { and, count, eq, inArray, isNull, ne, notInArray, sql } from "drizzle-orm";
import type { LinkedPlatform, PlatformAccountDTO } from "../../../shared/types/api";
import {
  achievementSet,
  platformAccount,
  playActivity,
  playtimeDay,
  presence,
  userAchievement,
  userAchievementSet,
  user,
  userGame,
  wowCharacter,
} from "../../database/schema";
import { dayIn } from "../../../shared/utils/time";
import { availablePlatforms, connectorFor } from "../../platforms";
import { wowLibrary } from "../../platforms/battlenet";
import {
  type PlatformAccess,
  PlatformAuthError,
  PlatformBusyError,
  type PlatformGame,
  type PlatformProfile,
  ServiceAccountError,
} from "../../platforms/types";
import { type XboxCredentials, XboxLinkError, renewXbox } from "../../platforms/xbox";
import { type Tx, db } from "../drizzle";
import { fail } from "../errors";
import { enqueue } from "../jobs";
import { seal, unseal } from "../secretBox";
import { forgetFinished, resolveGames } from "./gameService";
import { getPsnToken, isPsnReady, refusePsnToken } from "./psnAccountService";
import { announceLibrary, announcePresence } from "./visibilityService";
import { syncCharacters } from "./wowService";

/** Au-delà, le temps ajouté ne peut plus être attribué à un jour précis */
const MAX_GAP_MS = 3 * 86_400_000;
/** Une plateforme peut compter une longue partie d'un seul coup, à la fin */
const LATE_MINUTES = 12 * 60;

const isAccount = (userId: string, platform: LinkedPlatform) =>
  and(eq(platformAccount.userId, userId), eq(platformAccount.platform, platform));
/** Lignes de bibliothèque venues d'une synchronisation */
const isSynced = (userId: string, platform: LinkedPlatform) =>
  and(eq(userGame.userId, userId), eq(userGame.platform, platform), eq(userGame.manual, false));
const setsOf = (platform: LinkedPlatform) =>
  db
    .select({ id: achievementSet.id })
    .from(achievementSet)
    .where(eq(achievementSet.platform, platform));
const secretContext = (userId: string, platform: LinkedPlatform) => `${userId}:${platform}`;

/** Plateformes qu'un joueur peut relier maintenant */
export async function listAvailablePlatforms(): Promise<LinkedPlatform[]> {
  const psn = await isPsnReady();
  return availablePlatforms().filter((platform) => platform !== "playstation" || psn);
}

export async function listPlatformAccounts(userId: string): Promise<PlatformAccountDTO[]> {
  const [accounts, games, unlocked] = await Promise.all([
    db.select().from(platformAccount).where(eq(platformAccount.userId, userId)),
    db
      .select({ platform: userGame.platform, value: count() })
      .from(userGame)
      .where(and(eq(userGame.userId, userId), eq(userGame.manual, false)))
      .groupBy(userGame.platform),
    db
      .select({
        platform: achievementSet.platform,
        value: sql<number>`sum(${userAchievementSet.unlocked})::int`,
      })
      .from(userAchievementSet)
      .innerJoin(achievementSet, eq(achievementSet.id, userAchievementSet.setId))
      .where(eq(userAchievementSet.userId, userId))
      .groupBy(achievementSet.platform),
  ]);
  return accounts.map((account) => ({
    platform: account.platform,
    displayName: account.displayName,
    profileUrl: account.profileUrl,
    isPrivate: account.isPrivate,
    syncStatus: account.syncStatus,
    lastSyncAt: account.lastSyncAt?.toISOString() ?? null,
    games: games.find((row) => row.platform === account.platform)?.value ?? 0,
    achievements: unlocked.find((row) => row.platform === account.platform)?.value ?? 0,
  }));
}

/**
 * Relie un compte dont le joueur vient de prouver la propriété. S'il a gardé les données d'un autre
 * compte de cette plateforme, il doit d'abord les effacer : on ne mélange pas deux comptes.
 */
export async function linkAccount(
  userId: string,
  platform: LinkedPlatform,
  profile: Omit<PlatformProfile, "playing">,
  {
    credentials,
    alongside,
  }: {
    credentials?: object;
    /** Données à enregistrer avec le compte, avant la première synchronisation */
    alongside?: (tx: Tx) => Promise<void>;
  } = {},
): Promise<void> {
  await db.transaction(async (tx) => {
    const [taken] = await tx
      .select({ id: platformAccount.id })
      .from(platformAccount)
      .where(
        and(
          eq(platformAccount.platform, platform),
          eq(platformAccount.externalId, profile.externalId),
          ne(platformAccount.userId, userId),
          ne(platformAccount.syncStatus, "unlinked"),
        ),
      );
    if (taken) throw fail(409, "platform_already_linked");
    const [current] = await tx.select().from(platformAccount).where(isAccount(userId, platform));
    if (current && current.externalId !== profile.externalId) {
      const kept = await tx
        .select({ gameId: userGame.gameId })
        .from(userGame)
        .where(isSynced(userId, platform))
        .limit(1);
      if (kept.length) throw fail(409, "platform_other_account");
    }
    const values = {
      ...profile,
      isPrivate: false,
      syncStatus: "pending" as const,
      credentials: credentials ? seal(credentials, secretContext(userId, platform)) : null,
      nextPresenceAt: new Date(),
    };
    await tx
      .insert(platformAccount)
      .values({ userId, platform, ...values })
      .onConflictDoUpdate({
        target: [platformAccount.userId, platformAccount.platform],
        set: values,
      });
    await alongside?.(tx);
  });
  await enqueue("platform-sync", { userId, platform });
}

/**
 * Délie le compte. `keep` : jeux, succès et parties restent affichés, figés ; sinon tout ce qui vient
 * de cette plateforme est effacé, sauf les ajouts manuels. Les jetons disparaissent dans les deux cas.
 * Battle.net est toujours effacé : Blizzard l'exige dès que le compte est délié.
 */
export async function unlinkPlatform(
  userId: string,
  platform: LinkedPlatform,
  keep: boolean,
): Promise<void> {
  const mine = isAccount(userId, platform);
  await db.transaction(async (tx) => {
    const [account] = await tx.select().from(platformAccount).where(mine).for("update");
    if (!account) return;
    await tx
      .delete(presence)
      .where(and(eq(presence.userId, userId), eq(presence.source, platform)));
    const played = and(eq(playActivity.userId, userId), eq(playActivity.source, platform));
    if (keep && platform !== "battlenet") {
      await tx
        .update(platformAccount)
        .set({ syncStatus: "unlinked", credentials: null })
        .where(mine);
      await tx
        .update(playActivity)
        .set({ endedAt: new Date() })
        .where(and(played, isNull(playActivity.endedAt)));
      return;
    }
    await tx.delete(platformAccount).where(mine);
    if (platform === "battlenet") {
      await tx.delete(wowCharacter).where(eq(wowCharacter.userId, userId));
    }
    await tx.delete(userGame).where(isSynced(userId, platform));
    await forgetFinished(tx, userId);
    await tx.delete(playActivity).where(played);
    await tx
      .delete(playtimeDay)
      .where(and(eq(playtimeDay.userId, userId), eq(playtimeDay.platform, platform)));
    for (const table of [userAchievement, userAchievementSet]) {
      await tx
        .delete(table)
        .where(and(eq(table.userId, userId), inArray(table.setId, setsOf(platform))));
    }
  });
  await announcePresence(userId);
}

/** Au démarrage : relance les synchronisations demandées pendant que la file était arrêtée */
export async function resumePendingSyncs(): Promise<void> {
  const accounts = await db
    .select({ userId: platformAccount.userId, platform: platformAccount.platform })
    .from(platformAccount)
    .where(eq(platformAccount.syncStatus, "pending"));
  for (const account of accounts) await enqueue("platform-sync", account);
}

export async function requestSync(userId: string, platform: LinkedPlatform): Promise<void> {
  const [account] = await db
    .update(platformAccount)
    .set({ syncStatus: "pending" })
    .where(
      and(
        isAccount(userId, platform),
        notInArray(platformAccount.syncStatus, ["unlinked", "reconnect"]),
      ),
    )
    .returning({ id: platformAccount.id });
  if (!account) throw fail(404, "not_found");
  await enqueue("platform-sync", { userId, platform });
}

/**
 * Autorisation à jour pour lire ce compte. La ligne est verrouillée pendant un renouvellement :
 * deux renouvellements simultanés invalideraient le jeton l'un de l'autre.
 */
export async function getAccess(
  userId: string,
  platform: LinkedPlatform,
): Promise<PlatformAccess | null> {
  const access = await db.transaction(async (tx): Promise<PlatformAccess | null> => {
    const [account] = await tx
      .select()
      .from(platformAccount)
      .where(isAccount(userId, platform))
      .for("update");
    if (!account || ["unlinked", "reconnect"].includes(account.syncStatus)) return null;
    if (platform !== "xbox") return { externalId: account.externalId };
    const context = secretContext(userId, platform);
    let credentials = unseal<XboxCredentials>(account.credentials ?? "", context);
    if (!credentials) throw new PlatformAuthError("jeton illisible");
    if (credentials.expiresAt < Date.now()) {
      credentials = await renewXbox(credentials);
      await tx
        .update(platformAccount)
        .set({ credentials: seal(credentials, context) })
        .where(eq(platformAccount.id, account.id));
    }
    return { externalId: account.externalId, authorization: credentials.authorization };
  });
  // PlayStation se lit avec le compte de Calltoarms, jamais avec celui du joueur
  if (access && platform === "playstation") access.authorization = await getPsnToken();
  return access;
}

/** Enregistre l'échec d'une lecture. Les données déjà lues ne sont jamais touchées. */
export async function recordFailure(
  userId: string,
  platform: LinkedPlatform,
  error: unknown,
): Promise<void> {
  if (error instanceof ServiceAccountError) await refusePsnToken();
  const lost = error instanceof PlatformAuthError || error instanceof XboxLinkError;
  await db
    .update(platformAccount)
    .set({ syncStatus: lost ? "reconnect" : "error" })
    .where(and(isAccount(userId, platform), ne(platformAccount.syncStatus, "unlinked")));
  if (!lost && !(error instanceof PlatformBusyError)) throw error;
}

/** Tâche du worker : met à jour la bibliothèque, sans jamais rien en retirer */
export async function syncLibrary(userId: string, platform: LinkedPlatform): Promise<void> {
  const connector = connectorFor(platform);
  if (!connector?.configured()) return;
  try {
    const access = await getAccess(userId, platform);
    if (!access) return;
    const library =
      platform === "battlenet"
        ? wowLibrary(await syncCharacters(userId))
        : await connector.fetchLibrary(access);
    if (library?.length) await saveLibrary(userId, platform, library);
    await db
      .update(platformAccount)
      // Bibliothèque privée : la dernière copie reste affichée, et le joueur est prévenu
      .set({ syncStatus: "ok", isPrivate: library === null, lastSyncAt: new Date() })
      .where(and(isAccount(userId, platform), ne(platformAccount.syncStatus, "unlinked")));
    await enqueue("achievement-sync", { userId, platform });
  } catch (error) {
    await recordFailure(userId, platform, error);
  } finally {
    await announceLibrary(userId);
  }
}

const setIdOf = (item: PlatformGame) => item.achievementSet?.externalId ?? item.externalId;

async function saveLibrary(
  userId: string,
  platform: LinkedPlatform,
  library: PlatformGame[],
): Promise<void> {
  const ids = await resolveGames(platform, library);
  // Plusieurs applications peuvent désigner le même jeu (éditions, versions)
  const totals = new Map<number, typeof userGame.$inferInsert>();
  for (const item of library) {
    const gameId = ids.get(item.externalId)!;
    const previous = totals.get(gameId);
    const last = previous?.lastPlayedAt ?? null;
    totals.set(gameId, {
      userId,
      gameId,
      platform,
      playtimeMinutes: (previous?.playtimeMinutes ?? 0) + item.playtimeMinutes,
      recentMinutes: (previous?.recentMinutes ?? 0) + item.recentMinutes,
      lastPlayedAt:
        last && (!item.lastPlayedAt || last > item.lastPlayedAt) ? last : item.lastPlayedAt,
    });
  }
  const rows = [...totals.values()];
  const played = library.filter(
    (item) => item.achievements !== false && (item.playtimeMinutes > 0 || item.lastPlayedAt),
  );
  const excluded = (name: string) => sql.raw(`excluded."${name}"`);

  await db.transaction(async (tx) => {
    // Le compte a pu être délié pendant la lecture : ne rien réécrire derrière le joueur
    const [account] = await tx
      .select({ status: platformAccount.syncStatus, lastSyncAt: platformAccount.lastSyncAt })
      .from(platformAccount)
      .where(isAccount(userId, platform))
      .for("update");
    if (!account || account.status === "unlinked") return;
    await recordPlaytime(tx, userId, platform, rows, account.lastSyncAt);
    for (let i = 0; i < rows.length; i += 1000) {
      await tx
        .insert(userGame)
        .values(rows.slice(i, i + 1000))
        .onConflictDoUpdate({
          target: [userGame.userId, userGame.gameId, userGame.platform],
          set: {
            // Temps saisi à la main, ou devenu privé : la plateforme ne peut que l'augmenter
            playtimeMinutes: sql`case when ${userGame.manual} or ${excluded("playtimeMinutes")} = 0
              then greatest(${userGame.playtimeMinutes}, ${excluded("playtimeMinutes")})
              else ${excluded("playtimeMinutes")} end`,
            recentMinutes: excluded("recentMinutes"),
            lastPlayedAt: sql`coalesce(${excluded("lastPlayedAt")}, ${userGame.lastPlayedAt})`,
            missingSince: null,
          },
        });
    }
    // PSN liste des jeux joués, pas possédés : un absent est masqué ou privé, jamais retiré
    if (platform !== "playstation") {
      await tx
        .update(userGame)
        .set({ missingSince: new Date() })
        .where(
          and(
            isSynced(userId, platform),
            isNull(userGame.missingSince),
            notInArray(userGame.gameId, [...totals.keys()]),
          ),
        );
    }
    for (let i = 0; i < played.length; i += 1000) {
      const part = played.slice(i, i + 1000);
      const sets = await tx
        .insert(achievementSet)
        .values(
          part.map((item) => ({
            platform,
            externalId: setIdOf(item),
            gameId: ids.get(item.externalId)!,
          })),
        )
        .onConflictDoUpdate({
          target: [achievementSet.platform, achievementSet.externalId],
          set: { gameId: excluded("gameId") },
        })
        .returning({ id: achievementSet.id, externalId: achievementSet.externalId });
      const setIds = new Map(sets.map((row) => [row.externalId, row.id]));
      await tx
        .insert(userAchievementSet)
        .values(
          part.map((item) => ({
            userId,
            setId: setIds.get(setIdOf(item))!,
            lastPlayedAt: item.lastPlayedAt,
            mark:
              item.achievementSet?.mark ??
              `${item.playtimeMinutes}:${item.lastPlayedAt?.getTime() ?? 0}`,
          })),
        )
        .onConflictDoUpdate({
          target: [userAchievementSet.userId, userAchievementSet.setId],
          set: { mark: excluded("mark"), lastPlayedAt: excluded("lastPlayedAt") },
        });
    }
  });
}

/** Note dans l'historique le temps ajouté depuis la synchronisation précédente */
async function recordPlaytime(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  userId: string,
  platform: LinkedPlatform,
  rows: (typeof userGame.$inferInsert)[],
  lastSyncAt: Date | null,
): Promise<void> {
  const elapsed = Date.now() - (lastSyncAt?.getTime() ?? 0);
  if (!lastSyncAt || elapsed > MAX_GAP_MS) return;
  const [owner] = await tx
    .select({ timezone: user.timezone })
    .from(user)
    .where(eq(user.id, userId));
  const known = await tx
    .select({ gameId: userGame.gameId, minutes: userGame.playtimeMinutes })
    .from(userGame)
    .where(isSynced(userId, platform));
  const before = new Map(known.map((row) => [row.gameId, row.minutes]));
  const added = rows.flatMap((row) => {
    const minutes = (row.playtimeMinutes ?? 0) - (before.get(row.gameId) ?? Infinity);
    // Un bond impossible vient d'une fiche fusionnée ou d'une correction, pas d'une partie
    if (minutes <= 0 || minutes > elapsed / 60_000 + LATE_MINUTES) return [];
    const last = row.lastPlayedAt;
    const at = last && last.getTime() > lastSyncAt.getTime() - 86_400_000 ? last : new Date();
    return [{ userId, platform, gameId: row.gameId, minutes, day: dayIn(at, owner!.timezone) }];
  });
  if (!added.length) return;
  await tx
    .insert(playtimeDay)
    .values(added)
    .onConflictDoUpdate({
      target: [playtimeDay.userId, playtimeDay.day, playtimeDay.gameId, playtimeDay.platform],
      set: { minutes: sql`${playtimeDay.minutes} + ${sql.raw('excluded."minutes"')}` },
    });
}

/**
 * Tâche quotidienne : resynchronise les joueurs venus dans le mois. Les fiches de Blizzard doivent
 * être revérifiées sous 30 jours, même si le joueur ne vient plus.
 */
export async function schedulePlatformSyncs(): Promise<void> {
  const rows = await db.execute<{ userId: string; platform: LinkedPlatform }>(sql`
    select a."userId", a."platform"
    from ${platformAccount} a join "calltoarms"."user" u on u."id" = a."userId"
    where a."syncStatus" not in ('unlinked', 'reconnect') and u."suspendedAt" is null
      and (u."lastSeenAt" > now() - interval '30 days'
        or (a."platform" = 'battlenet' and a."lastSyncAt" < now() - interval '20 days'))`);
  for (const { userId, platform } of rows) await enqueue("platform-sync", { userId, platform });
}
