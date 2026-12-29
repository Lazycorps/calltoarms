import { and, count, eq, sql } from "drizzle-orm";
import type { PlatformAccountDTO } from "../../../shared/types/api";
import { platformAccount, playActivity, presence, userGame } from "../../database/schema";
import { steam } from "../../platforms/steam";
import { PlatformBusyError } from "../../platforms/types";
import { db } from "../drizzle";
import { fail } from "../errors";
import { enqueue } from "../jobs";
import { publish } from "../realtime";
import { resolveSteamGames } from "./gameService";
import { getFriendIds } from "./visibilityService";

export async function listPlatformAccounts(userId: string): Promise<PlatformAccountDTO[]> {
  const rows = await db
    .select({
      account: platformAccount,
      games: count(userGame.gameId),
    })
    .from(platformAccount)
    .leftJoin(
      userGame,
      and(
        eq(userGame.userId, platformAccount.userId),
        eq(userGame.platform, platformAccount.platform),
      ),
    )
    .where(eq(platformAccount.userId, userId))
    .groupBy(platformAccount.id);
  return rows.map(({ account, games }) => ({
    platform: account.platform,
    displayName: account.displayName,
    profileUrl: account.profileUrl,
    isPrivate: account.isPrivate,
    syncStatus: account.syncStatus,
    lastSyncAt: account.lastSyncAt?.toISOString() ?? null,
    games,
  }));
}

/** Lie un SteamID déjà vérifié par OpenID */
export async function linkSteam(userId: string, steamId: string): Promise<void> {
  const [existing] = await db
    .select({ userId: platformAccount.userId })
    .from(platformAccount)
    .where(and(eq(platformAccount.platform, "steam"), eq(platformAccount.externalId, steamId)));
  if (existing && existing.userId !== userId) throw fail(409, "platform_already_linked");
  if (!existing) {
    // Changement de compte Steam : les données de l'ancien sont effacées
    await unlinkPlatform(userId, "steam");
    const [profile] = await steam.fetchProfiles([steamId]).catch(() => []);
    await db.insert(platformAccount).values({
      userId,
      platform: "steam",
      externalId: steamId,
      displayName: profile?.displayName,
      avatarUrl: profile?.avatarUrl,
      profileUrl: profile?.profileUrl,
    });
  }
  await enqueue("steam-sync", { userId });
}

/** Délie le compte et efface tout ce qui en provient */
export async function unlinkPlatform(userId: string, platform: "steam"): Promise<void> {
  await db.transaction(async (tx) => {
    const removed = await tx
      .delete(platformAccount)
      .where(and(eq(platformAccount.userId, userId), eq(platformAccount.platform, platform)))
      .returning({ id: platformAccount.id });
    if (!removed.length) return;
    await tx
      .delete(userGame)
      .where(and(eq(userGame.userId, userId), eq(userGame.platform, platform)));
    await tx
      .delete(presence)
      .where(and(eq(presence.userId, userId), eq(presence.source, platform)));
    await tx.delete(playActivity).where(eq(playActivity.userId, userId));
  });
  await publish(await getFriendIds(userId), { type: "presence" });
}

export async function requestSteamSync(userId: string): Promise<void> {
  const [account] = await db
    .update(platformAccount)
    .set({ syncStatus: "pending" })
    .where(and(eq(platformAccount.userId, userId), eq(platformAccount.platform, "steam")))
    .returning({ id: platformAccount.id });
  if (!account) throw fail(404, "not_found");
  await enqueue("steam-sync", { userId });
}

/** Tâche du worker : remplace la bibliothèque Steam du joueur */
export async function syncSteamLibrary(userId: string): Promise<void> {
  const isAccount = and(eq(platformAccount.userId, userId), eq(platformAccount.platform, "steam"));
  const [account] = await db.select().from(platformAccount).where(isAccount);
  if (!account) return;
  try {
    const library = await steam.fetchLibrary(account.externalId);
    if (library) {
      const ids = await resolveSteamGames(library);
      // Plusieurs applications Steam peuvent désigner le même jeu (éditions, versions)
      const totals = new Map<number, typeof userGame.$inferInsert>();
      for (const item of library) {
        const gameId = ids.get(item.externalId)!;
        const previous = totals.get(gameId);
        const last = previous?.lastPlayedAt ?? null;
        totals.set(gameId, {
          userId,
          gameId,
          platform: "steam",
          playtimeMinutes: (previous?.playtimeMinutes ?? 0) + item.playtimeMinutes,
          recentMinutes: (previous?.recentMinutes ?? 0) + item.recentMinutes,
          lastPlayedAt:
            last && (!item.lastPlayedAt || last > item.lastPlayedAt) ? last : item.lastPlayedAt,
        });
      }
      const rows = [...totals.values()];
      await db.transaction(async (tx) => {
        await tx
          .delete(userGame)
          .where(and(eq(userGame.userId, userId), eq(userGame.platform, "steam")));
        for (let i = 0; i < rows.length; i += 1000) {
          await tx.insert(userGame).values(rows.slice(i, i + 1000));
        }
      });
    }
    // Bibliothèque privée : garder la dernière copie et l'indiquer au joueur
    await db
      .update(platformAccount)
      .set({ syncStatus: "ok", isPrivate: library === null, lastSyncAt: new Date() })
      .where(isAccount);
  } catch (error) {
    await db.update(platformAccount).set({ syncStatus: "error" }).where(isAccount);
    if (!(error instanceof PlatformBusyError)) throw error;
  } finally {
    await publish([userId], { type: "library" });
  }
}

/** Tâche quotidienne : resynchronise les joueurs venus dans le mois */
export async function scheduleSteamSyncs(): Promise<void> {
  const rows = await db.execute<{ userId: string }>(sql`
    select a."userId" from ${platformAccount} a join "calltoarms"."user" u on u."id" = a."userId"
    where a."platform" = 'steam' and u."suspendedAt" is null
      and u."lastSeenAt" > now() - interval '30 days'`);
  for (const row of rows) await enqueue("steam-sync", { userId: row.userId });
}
