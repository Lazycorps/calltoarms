import { and, eq, inArray, isNull, lte, notInArray, sql } from "drizzle-orm";
import type { LinkedPlatform } from "../../../shared/types/api";
import {
  gameExternalId,
  platformAccount,
  playActivity,
  presence,
  user,
} from "../../database/schema";
import { STEAM_BATCH, fetchSteamProfiles, steamConfigured } from "../../platforms/steam";
import { PlatformAuthError, PlatformBusyError, type PlatformProfile } from "../../platforms/types";
import { fetchXboxTitles, xboxConfigured } from "../../platforms/xbox";
import { db } from "../drizzle";
import { enqueue } from "../jobs";
import { publish } from "../realtime";
import { getGame, resolveGames } from "./gameService";
import { getAccess, recordFailure } from "./platformService";
import { getFriendIds } from "./visibilityService";

const MINUTE = 60_000;
/** `active` : le joueur ou un ami est sur Calltoarms. Xbox demande un appel par joueur : plus rare. */
const INTERVALS = {
  steam: { active: MINUTE, idle: 10 * MINUTE },
  xbox: { active: 2 * MINUTE, idle: 15 * MINUTE },
};
type LivePlatform = keyof typeof INTERVALS;
/** Au plus 40 lots par passage : 57 600 appels par jour, sous le quota Steam */
const MAX_STEAM_PER_RUN = 40 * STEAM_BATCH;
/** Au plus 72 000 appels par jour, sous le quota Xbox */
const MAX_XBOX_PER_RUN = 50;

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

/** Comptes arrivés à échéance, ou celui de `userId` tout de suite */
async function findDue(
  platform: LivePlatform,
  limit: number,
  userId?: string,
): Promise<DueAccount[]> {
  const recent = sql`now() - interval '15 minutes'`;
  return await db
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
        eq(platformAccount.platform, platform),
        userId
          ? eq(platformAccount.userId, userId)
          : lte(platformAccount.nextPresenceAt, new Date()),
        notInArray(platformAccount.syncStatus, ["unlinked", "reconnect"]),
        isNull(user.suspendedAt),
      ),
    )
    .orderBy(platformAccount.nextPresenceAt)
    .limit(limit);
}

/**
 * Tâche du worker, chaque minute : lit les profils Steam arrivés à échéance.
 * Avec `userId`, lit tout de suite ce joueur (compte qui vient d'être relié ou resynchronisé).
 */
export async function pollSteamPresence(userId?: string): Promise<number> {
  if (!steamConfigured()) return 0;
  const due = await findDue("steam", MAX_STEAM_PER_RUN, userId);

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

/** Titres Xbox inconnus déjà recherchés, pour ne relire la bibliothèque qu'une fois par titre */
const searched = new Set<string>();

/** Même tâche pour Xbox : un appel par joueur, avec sa propre autorisation */
export async function pollXboxPresence(userId?: string): Promise<number> {
  if (!xboxConfigured()) return 0;
  const due = await findDue("xbox", MAX_XBOX_PER_RUN, userId);
  let read = 0;
  for (const account of due) {
    try {
      const access = await getAccess(account.userId, "xbox");
      if (!access) continue;
      await applyXbox(account, await fetchXboxTitles(access));
      read++;
    } catch (error) {
      if (error instanceof PlatformBusyError) return read;
      if (error instanceof PlatformAuthError) {
        await recordFailure(account.userId, "xbox", error);
        continue;
      }
      console.error("[xbox] présence", (error as Error).message);
      // Un compte illisible attend son tour, sans bloquer les suivants
      await schedule(account, "xbox");
    }
  }
  return read;
}

async function applyXbox(account: DueAccount, titles: string[]): Promise<void> {
  // La bibliothèque ne retient que les vrais jeux Xbox : ni applications, ni jeux déjà vus sur Steam
  const known = titles.length
    ? await db
        .select({ externalId: gameExternalId.externalId, gameId: gameExternalId.gameId })
        .from(gameExternalId)
        .where(and(eq(gameExternalId.platform, "xbox"), inArray(gameExternalId.externalId, titles)))
    : [];
  await applyGame(account, "xbox", known[0]?.gameId ?? null);
  if (known.length || !titles.length) return;
  // Peut-être un jeu lancé pour la première fois : la bibliothèque le dira
  const keys = titles.map((title) => `${account.userId}:${title}`);
  if (keys.every((key) => searched.has(key))) return;
  if (searched.size > 10_000) searched.clear();
  for (const key of keys) searched.add(key);
  await enqueue("platform-sync", { userId: account.userId, platform: "xbox" });
}

async function applyProfiles(accounts: DueAccount[], profiles: PlatformProfile[]): Promise<void> {
  const byId = new Map(profiles.map((profile) => [profile.externalId, profile]));
  const playing = profiles.flatMap((profile) => (profile.playing ? [profile.playing] : []));
  const games = await resolveGames("steam", playing);
  for (const account of accounts) {
    const profile = byId.get(account.externalId);
    const gameId = profile?.playing ? games.get(profile.playing.externalId)! : null;
    await applyGame(
      account,
      "steam",
      gameId,
      profile && {
        displayName: profile.displayName,
        avatarUrl: profile.avatarUrl,
        profileUrl: profile.profileUrl,
      },
    );
  }
}

/** Enregistre le jeu en cours d'un compte, puis planifie sa prochaine lecture */
async function applyGame(
  account: DueAccount,
  platform: LivePlatform,
  gameId: number | null,
  profile?: Pick<PlatformProfile, "displayName" | "avatarUrl" | "profileUrl">,
): Promise<void> {
  const mine = and(eq(presence.userId, account.userId), eq(presence.source, platform));
  const [previous] = await db.select().from(presence).where(mine);
  const now = Date.now();
  const wasPlaying = previous && previous.expiresAt.getTime() > now ? previous.gameId : null;
  // Survit à deux lectures manquées, puis disparaît seul si le worker s'arrête
  const expiresAt = new Date(now + intervalOf(account, platform) * 2 + 3 * MINUTE);
  if (gameId && gameId === wasPlaying) {
    await db.update(presence).set({ expiresAt }).where(mine);
  } else if (gameId || previous) {
    await switchGame(account.userId, platform, gameId, expiresAt);
  }
  await schedule(account, platform, profile);
}

const intervalOf = (account: DueAccount, platform: LivePlatform) =>
  INTERVALS[platform][account.active ? "active" : "idle"];

async function schedule(
  account: DueAccount,
  platform: LivePlatform,
  profile?: Pick<PlatformProfile, "displayName" | "avatarUrl" | "profileUrl">,
): Promise<void> {
  await db
    .update(platformAccount)
    .set({
      // Léger recul : la tâche passe chaque minute, l'échéance doit être atteinte
      nextPresenceAt: new Date(Date.now() + intervalOf(account, platform) - 5_000),
      ...profile,
    })
    .where(and(eq(platformAccount.userId, account.userId), eq(platformAccount.platform, platform)));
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
