import { z } from "zod";
import { CHAT_LIMITS } from "./chat";
import { COMMUNITY_LIMITS } from "./community";

export const USERNAME_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_-]{2,19}$/;
const RESERVED = new Set(["admin", "calltoarms", "support", "moderation", "moderator", "search"]);

export const REPORT_REASONS = [
  "harassment",
  "spam",
  "hate",
  "impersonation",
  "minor",
  "other",
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const reportSubject = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("user"), targetUserId: z.uuid() }),
  z.strictObject({ kind: z.literal("message"), messageId: z.int().positive() }),
  /** Adresse (slug) de la communauté */
  z.strictObject({ kind: z.literal("community"), community: z.string().min(1).max(100) }),
]);
export type ReportSubject = z.infer<typeof reportSubject>;

export const isUsernameValid = (value: string) =>
  USERNAME_PATTERN.test(value) && !RESERVED.has(value.toLowerCase());

/** Texte facultatif : une chaîne vide devient null */
export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);

function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("fr", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export const profileFields = {
  username: z.string().trim().refine(isUsernameValid),
  displayName: z.string().trim().min(1).max(40),
  // Pas de `optionalText` : absent d'une mise à jour partielle, il effacerait la bio
  bio: z.string().trim().max(300),
  timezone: z.string().max(64).refine(isTimeZone),
  presenceVisibility: z.enum(["friends", "nobody"]),
  libraryVisibility: z.enum(["friends", "nobody"]),
  discoverable: z.boolean(),
};

const PUSH_HOSTS = [
  "fcm.googleapis.com",
  "updates.push.services.mozilla.com",
  "web.push.apple.com",
  ".push.apple.com",
  ".notify.windows.com",
];

/**
 * Le serveur envoie des requêtes à cette adresse fournie par le navigateur : seuls les services
 * de push connus sont acceptés, pour ne pas servir de relais vers le réseau interne.
 */
export function isPushEndpoint(value: string): boolean {
  try {
    const { protocol, hostname } = new URL(value);
    return (
      protocol === "https:" &&
      PUSH_HOSTS.some((host) =>
        host.startsWith(".") ? hostname.endsWith(host) : hostname === host,
      )
    );
  } catch {
    return false;
  }
}

export const communityFields = z.strictObject({
  name: z.string().trim().min(3).max(COMMUNITY_LIMITS.name),
  description: optionalText(COMMUNITY_LIMITS.description),
  visibility: z.enum(["private", "public"]),
  gameId: z.int().positive().nullable(),
});

export const channelFields = z.strictObject({
  name: z.string().trim().min(1).max(CHAT_LIMITS.channelName),
});
export const messageContent = z.string().trim().min(1).max(CHAT_LIMITS.message);
