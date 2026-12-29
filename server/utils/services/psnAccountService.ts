import { eq } from "drizzle-orm";
import type { PsnAccountDTO, PsnTrialDTO } from "../../../shared/types/api";
import { auditLog, serviceAccount, user } from "../../database/schema";
import {
  type PsnCredentials,
  findPsnPlayer,
  loginPsn,
  playstation,
  readPsnAbout,
  renewPsn,
} from "../../platforms/playstation";
import { PlatformAuthError, PlatformBusyError, ServiceAccountError } from "../../platforms/types";
import { db } from "../drizzle";
import { fail } from "../errors";
import { seal, secretsConfigured, unseal } from "../secretBox";
import { notify } from "./notificationService";

/** Compte PSN de Calltoarms : saisi par un administrateur, il sert à lire tous les joueurs */
const WARNING_MS = 7 * 86_400_000;
const CONTEXT = "service:playstation";
const isPsn = eq(serviceAccount.platform, "playstation");

const readAccount = async () => (await db.select().from(serviceAccount).where(isPsn))[0];

function statusOf(account: typeof serviceAccount.$inferSelect | undefined) {
  if (!secretsConfigured()) return "unconfigured";
  if (!account) return "missing";
  if (!account.enabled) return "stopped";
  const left = account.expiresAt.getTime() - Date.now();
  if (!account.credentials || left <= 0) return "refused";
  return left < WARNING_MS ? "expiring" : "ok";
}

/** État du compte. Le jeton n'est jamais renvoyé, même en partie. */
export async function getPsnAccount(): Promise<PsnAccountDTO> {
  const account = await readAccount();
  return {
    status: statusOf(account),
    displayName: account?.displayName ?? null,
    expiresAt: account?.expiresAt.toISOString() ?? null,
  };
}

export const isPsnReady = async () => ["ok", "expiring"].includes(statusOf(await readAccount()));

/** Traduit une panne de PSN pour l'écran ; un compte refusé est noté au passage */
export async function askPsn<T>(call: (token: string) => Promise<T>): Promise<T> {
  try {
    return await call(await getPsnToken());
  } catch (error) {
    if (error instanceof ServiceAccountError) await refusePsnToken();
    if (error instanceof PlatformBusyError) throw fail(503, "platform_busy");
    throw error;
  }
}

/** Enregistre le compte à partir de son NPSSO, qui n'est ni gardé ni journalisé */
export async function savePsnAccount(actorId: string, npsso: string): Promise<void> {
  if (!secretsConfigured()) throw fail(503, "platform_unavailable");
  try {
    const credentials = await loginPsn(npsso);
    const profile = await findPsnPlayer(credentials.accessToken, "me");
    const values = {
      displayName: profile?.displayName ?? null,
      credentials: seal(credentials, CONTEXT),
      expiresAt: new Date(credentials.refreshExpiresAt),
      enabled: true,
      warnedAt: null,
      updatedAt: new Date(),
    };
    await db
      .insert(serviceAccount)
      .values({ platform: "playstation", ...values })
      .onConflictDoUpdate({ target: serviceAccount.platform, set: values });
  } catch (error) {
    if (error instanceof PlatformAuthError) throw fail(400, "psn_token_refused");
    if (error instanceof PlatformBusyError) throw fail(503, "platform_busy");
    throw error;
  }
  await db.insert(auditLog).values({ actorId, action: "psn.token", target: "playstation" });
}

/** Arrêt d'urgence, ou reprise. Les données déjà lues restent affichées. */
export async function setPsnEnabled(actorId: string, enabled: boolean): Promise<void> {
  const [account] = await db
    .update(serviceAccount)
    .set({ enabled, updatedAt: new Date() })
    .where(isPsn)
    .returning({ platform: serviceAccount.platform });
  if (!account) throw fail(404, "not_found");
  await db
    .insert(auditLog)
    .values({ actorId, action: enabled ? "psn.start" : "psn.stop", target: "playstation" });
}

/** Jeton d'accès à jour. La ligne est verrouillée : un seul renouvellement à la fois. */
export async function getPsnToken(): Promise<string> {
  const token = await db.transaction(async (tx) => {
    const [account] = await tx.select().from(serviceAccount).where(isPsn).for("update");
    if (!account?.enabled || !account.credentials) return null;
    let credentials = unseal<PsnCredentials>(account.credentials, CONTEXT);
    if (credentials && credentials.expiresAt < Date.now()) {
      try {
        credentials = await renewPsn(credentials);
      } catch (error) {
        if (!(error instanceof PlatformAuthError)) throw error;
        credentials = null;
      }
      if (credentials) {
        await tx
          .update(serviceAccount)
          .set({
            credentials: seal(credentials, CONTEXT),
            expiresAt: new Date(credentials.refreshExpiresAt),
          })
          .where(isPsn);
      }
    }
    // Refusé par Sony, ou clé de chiffrement changée : à saisir de nouveau
    if (!credentials) await tx.update(serviceAccount).set({ credentials: null }).where(isPsn);
    return credentials?.accessToken ?? null;
  });
  if (!token) throw new PlatformBusyError("compte PSN indisponible");
  return token;
}

/** Jeton d'accès rejeté avant l'heure : le prochain appel le renouvelle, ou constate le refus */
export async function refusePsnToken(): Promise<void> {
  await db.transaction(async (tx) => {
    const [account] = await tx.select().from(serviceAccount).where(isPsn).for("update");
    const credentials = unseal<PsnCredentials>(account?.credentials ?? "", CONTEXT);
    if (!credentials) return;
    await tx
      .update(serviceAccount)
      .set({ credentials: seal({ ...credentials, expiresAt: 0 }, CONTEXT) })
      .where(isPsn);
  });
}

/** Essai : ce que PSN laisse lire d'un joueur, en nombres seulement */
export const tryPsnPlayer = (onlineId: string): Promise<PsnTrialDTO> =>
  askPsn(async (token) => {
    const player = await findPsnPlayer(token, onlineId);
    if (!player) throw fail(404, "psn_not_found");
    const { texts } = await readPsnAbout(token, {
      externalId: player.externalId,
      onlineId: player.displayName ?? onlineId,
    });
    const library = await playstation.fetchLibrary({
      externalId: player.externalId,
      authorization: token,
    });
    return {
      about: texts.some(Boolean) ? "readable" : texts.length ? "empty" : "hidden",
      library: library && {
        games: library.length,
        withPlaytime: library.filter((game) => game.playtimeMinutes > 0).length,
        withTrophies: library.filter((game) => game.achievementSet).length,
      },
    };
  });

/** Tâche quotidienne : prévient une fois les administrateurs avant que le jeton n'expire */
export async function warnPsnExpiry(): Promise<void> {
  const account = await readAccount();
  if (!account || account.warnedAt || !["expiring", "refused"].includes(statusOf(account))) return;
  const admins = await db.select({ id: user.id }).from(user).where(eq(user.role, "admin"));
  await notify({ userIds: admins.map((row) => row.id), type: "psn_expiring" });
  await db.update(serviceAccount).set({ warnedAt: new Date() }).where(isPsn);
}
