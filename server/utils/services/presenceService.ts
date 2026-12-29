import { and, eq, inArray, isNull, lte, ne, sql } from "drizzle-orm";
import type { LinkedPlatform } from "../../../shared/types/api";
import { platformAccount, playActivity, presence, user } from "../../database/schema";
import { STEAM_BATCH, fetchSteamProfiles, steamConfigured } from "../../platforms/steam";
import { PlatformBusyError, type PlatformProfile } from "../../platforms/types";
import { db } from "../drizzle";
import { enqueue } from "../jobs";
import { publish } from "../realtime";
import { getGame, resolveGames } from "./gameService";
import { getFriendIds } from "./visibilityService";

const MINUTE = 60_000;
/** Joueur suivi de près : lui ou un ami est sur Calltoarms */
export const ACTIVE_INTERVAL = MINUTE;
export const IDLE_INTERVAL = 10 * MINUTE;
/** Au plus 40 lots par passage : 57 600 appels par jour, sous le quota Steam */
const MAX_ACCOUNTS_PER_RUN = 40 * STEAM_BATCH;

async function announce(userId: string): Promise<void> {
  const [row] = await db
    .select({ visibility: user.presenceVisibility })
    .from(user)
    .where(eq(user.id, userId));
  const friends = row?.visibility === "friends" ? await getFriendIds(userId) : [];
  await publish([userId, ...friends], { type: "presence", id: userId });
}

export async function setAvailable(
  userId: string,
  input: { gameId: number | null; note: string | null; minutes: number },
): Promise<void> {
  if (input.gameId) await getGame({ id: input.gameId });
  const values = {
    state: "available" as const,
    gameId: input.gameId,
    note: input.note,
    startedAt: new Date(),
    expiresAt: new Date(Date.now() + input.minutes * MINUTE),
  };
  await db
    .insert(presence)
    .values({ userId, source: "manual", ...values })
    .onConflictDoUpdate({ target: [presence.userId, presence.source], set: values });
  await announce(userId);
}

export async function clearAvailable(userId: string): Promise<void> {
  await db.delete(presence).where(and(eq(presence.userId, userId), eq(presence.source, "manual")));
  await announce(userId);
}

interface DueAccount {
  userId: string;
  externalId: string;
  active: boolean;
}

/**
 * Tâche du worker, chaque minute : lit les profils Steam arrivés à échéance.
 * Avec `userId`, lit tout de suite ce joueur (compte qui vient d'être relié ou resynchronisé).
 */
export async function pollSteamPresence(userId?: string): Promise<number> {
  if (!steamConfigured()) return 0;
  const recent = sql`now() - interval '15 minutes'`;
  const due = await db
    .select({
      userId: platformAccount.userId,
      externalId: platformAccount.externalId,
      active: sql<boolean>`(${user.lastSeenAt} > ${recent} or exists (
        select 1 from "calltoarms"."friendship" f
        join "calltoarms"."user" u
          on u."id" = case when f."userAId" = ${user.id} then f."userBId" else f."userAId" end
        where f."status" = 'accepted' and (f."userAId" = ${user.id} or f."userBId" = ${user.id})
          and u."lastSeenAt" > ${recent}))`,
    })
    .from(platformAccount)
    .innerJoin(user, eq(user.id, platformAccount.userId))
    .where(
      and(
        eq(platformAccount.platform, "steam"),
        userId
          ? eq(platformAccount.userId, userId)
          : lte(platformAccount.nextPresenceAt, new Date()),
        ne(platformAccount.syncStatus, "unlinked"),
        isNull(user.suspendedAt),
      ),
    )
    .orderBy(platformAccount.nextPresenceAt)
    .limit(MAX_ACCOUNTS_PER_RUN);

  for (let i = 0; i < due.length; i += STEAM_BATCH) {
    const batch = due.slice(i, i + STEAM_BATCH);
    try {
      await applyProfiles(batch, await fetchSteamProfiles(batch.map((item) => item.externalId)));
    } catch (error) {
      // Quota ou saturation : on s'arrête, les échéances restent en place pour le prochain passage
      if (error instanceof PlatformBusyError) return i;
      console.error("[steam] présence", (error as Error).message);
    }
  }
  return due.length;
}

async function applyProfiles(accounts: DueAccount[], profiles: PlatformProfile[]): Promise<void> {
  const byId = new Map(profiles.map((profile) => [profile.externalId, profile]));
  const playing = profiles.flatMap((profile) => (profile.playing ? [profile.playing] : []));
  const games = await resolveGames("steam", playing);
  const current = await db
    .select()
    .from(presence)
    .where(
      and(
        inArray(
          presence.userId,
          accounts.map((account) => account.userId),
        ),
        eq(presence.source, "steam"),
      ),
    );
  const before = new Map(current.map((row) => [row.userId, row]));

  for (const account of accounts) {
    const now = Date.now();
    const interval = account.active ? ACTIVE_INTERVAL : IDLE_INTERVAL;
    const previous = before.get(account.userId);
    const wasPlaying = previous && previous.expiresAt.getTime() > now ? previous.gameId : null;
    const profile = byId.get(account.externalId);
    const gameId = profile?.playing ? games.get(profile.playing.externalId)! : null;
    // Survit à deux lectures manquées, puis disparaît seul si le worker s'arrête
    const expiresAt = new Date(now + interval * 2 + 3 * MINUTE);

    if (gameId && gameId === wasPlaying) {
      await db
        .update(presence)
        .set({ expiresAt })
        .where(and(eq(presence.userId, account.userId), eq(presence.source, "steam")));
    } else if (gameId || previous) {
      await switchGame(account.userId, "steam", gameId, expiresAt);
    }
    await db
      .update(platformAccount)
      .set({
        // Léger recul : la tâche passe chaque minute, l'échéance doit être atteinte
        nextPresenceAt: new Date(now + interval - 5_000),
        ...(profile
          ? {
              displayName: profile.displayName,
              avatarUrl: profile.avatarUrl,
              profileUrl: profile.profileUrl,
            }
          : {}),
      })
      .where(
        and(eq(platformAccount.userId, account.userId), eq(platformAccount.platform, "steam")),
      );
  }
}

async function switchGame(
  userId: string,
  source: LinkedPlatform,
  gameId: number | null,
  expiresAt: Date,
): Promise<void> {
  const now = new Date();
  const ended = await db.transaction(async (tx) => {
    const finished = await tx
      .update(playActivity)
      .set({ endedAt: now })
      .where(
        and(
          eq(playActivity.userId, userId),
          eq(playActivity.source, source),
          isNull(playActivity.endedAt),
        ),
      )
      .returning({ id: playActivity.id });
    if (gameId) {
      const values = { state: "playing" as const, gameId, startedAt: now, expiresAt };
      await tx
        .insert(presence)
        .values({ userId, source, ...values })
        .onConflictDoUpdate({ target: [presence.userId, presence.source], set: values });
      await tx.insert(playActivity).values({ userId, gameId, source, startedAt: now });
    } else {
      await tx
        .delete(presence)
        .where(and(eq(presence.userId, userId), eq(presence.source, source)));
    }
    return finished.length > 0;
  });
  await announce(userId);
  // Partie finie : temps et succès suivent, une fois comptés par la plateforme
  if (ended) await enqueue("platform-sync", { userId, platform: source }, { startAfter: 300 });
}
