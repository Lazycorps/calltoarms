import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import messages from "../../../i18n/locales/fr.json";
import type {
  NotificationData,
  NotificationDTO,
  NotificationType,
} from "../../../shared/types/api";
import { notificationLink, notificationTextKey } from "../../../shared/utils/notifications";
import {
  communityMember,
  mute,
  notification,
  notificationPref,
  pushSubscription,
  user,
} from "../../database/schema";
import { db } from "../drizzle";
import { enqueue } from "../jobs";
import { sendPush } from "../push";
import { publish } from "../realtime";
import { playerColumns, toPlayerCard } from "./visibilityService";

interface NotifyInput {
  userIds: string[];
  type: NotificationType;
  actorId?: string;
  data?: NotificationData;
  /** Communauté à l'origine : ceux qui y ont coupé les notifications ne reçoivent rien */
  communityId?: string | null;
}

/** Enregistre les notifications (hors sourdines), les diffuse en direct et prépare les push. */
export async function notify({
  userIds,
  type,
  actorId,
  data = {},
  communityId,
}: NotifyInput): Promise<void> {
  const targets = [...new Set(userIds)].filter((id) => id !== actorId);
  if (!targets.length) return;

  const silenced = new Set<string>();
  const mutedBy = [
    actorId ? eq(mute.mutedUserId, actorId) : undefined,
    data.gameId ? eq(mute.gameId, data.gameId) : undefined,
  ].filter((condition) => condition !== undefined);
  // Une session acceptée doit toujours prévenir : les sourdines ne visent que les sollicitations
  if (
    mutedBy.length &&
    ["call_received", "session_invite", "community_invite", "community_mention"].includes(type)
  ) {
    const rows = await db
      .select({ userId: mute.userId })
      .from(mute)
      .where(and(inArray(mute.userId, targets), or(...mutedBy)));
    for (const row of rows) silenced.add(row.userId);
  }

  if (communityId) {
    const rows = await db
      .select({ userId: communityMember.userId })
      .from(communityMember)
      .where(and(eq(communityMember.communityId, communityId), eq(communityMember.notify, "none")));
    for (const row of rows) silenced.add(row.userId);
  }

  const recipients = targets.filter((id) => !silenced.has(id));
  if (!recipients.length) return;
  const created = await db
    .insert(notification)
    .values(recipients.map((userId) => ({ userId, type, actorId, data })))
    .returning({ id: notification.id });
  await publish(recipients, { type: "notification" });
  await enqueue("push", { notificationIds: created.map((row) => row.id) });
}

export async function listNotifications(
  userId: string,
): Promise<{ items: NotificationDTO[]; unread: number }> {
  const rows = await db
    .select({ notification, actor: playerColumns })
    .from(notification)
    .leftJoin(user, eq(user.id, notification.actorId))
    .where(eq(notification.userId, userId))
    .orderBy(desc(notification.createdAt))
    .limit(50);
  const [count] = await db
    .select({ value: sql<number>`count(*)::int` })
    .from(notification)
    .where(and(eq(notification.userId, userId), isNull(notification.readAt)));
  return {
    unread: count?.value ?? 0,
    items: rows.map(({ notification: item, actor }) => ({
      id: item.id,
      type: item.type,
      actor: actor ? toPlayerCard(actor) : null,
      data: item.data,
      readAt: item.readAt?.toISOString() ?? null,
      createdAt: item.createdAt.toISOString(),
    })),
  };
}

export async function markNotificationsRead(userId: string): Promise<void> {
  await db
    .update(notification)
    .set({ readAt: new Date() })
    .where(and(eq(notification.userId, userId), isNull(notification.readAt)));
  await publish([userId], { type: "notification" });
}

/** Minutes écoulées depuis minuit dans un fuseau */
export function localMinutes(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  return value("hour") * 60 + value("minute");
}

/** Plage pouvant passer minuit (22 h → 8 h) */
export function isQuiet(minutes: number, start: number | null, end: number | null): boolean {
  if (start === null || end === null || start === end) return false;
  return start < end ? minutes >= start && minutes < end : minutes >= start || minutes < end;
}

function renderText(type: NotificationType, data: NotificationData, actor: string): string {
  const template = (messages.notifications as Record<string, string>)[
    notificationTextKey(type, data)
  ];
  const values: Record<string, string> = {
    actor,
    game: data.gameName ?? "",
    title: data.title ?? "",
    community: data.community ?? "",
  };
  return (template ?? type).replaceAll(/\{(\w+)\}/g, (_, key: string) => values[key] ?? "");
}

/** Tâche du worker : envoie les push, en respectant préférences et heures calmes */
export async function deliverPush(notificationIds: string[], now = new Date()): Promise<void> {
  const rows = await db
    .select({ notification, timezone: user.timezone, pref: notificationPref })
    .from(notification)
    .innerJoin(user, eq(user.id, notification.userId))
    .leftJoin(notificationPref, eq(notificationPref.userId, notification.userId))
    .where(inArray(notification.id, notificationIds));

  for (const { notification: item, timezone, pref } of rows) {
    if (item.readAt || pref?.disabledPush.includes(item.type)) continue;
    if (pref && isQuiet(localMinutes(now, timezone), pref.quietStart, pref.quietEnd)) continue;
    const targets = await db
      .select()
      .from(pushSubscription)
      .where(eq(pushSubscription.userId, item.userId));
    if (!targets.length) continue;

    const [actor] = item.actorId
      ? await db.select(playerColumns).from(user).where(eq(user.id, item.actorId))
      : [];
    const message = {
      title: "Calltoarms",
      body: renderText(item.type, item.data, actor ? toPlayerCard(actor).displayName : ""),
      url: notificationLink(item.type, item.data),
      tag: item.data.callId ?? item.data.sessionId ?? item.type,
    };
    for (const target of targets) {
      if ((await sendPush(target, message)) === "gone") {
        await db.delete(pushSubscription).where(eq(pushSubscription.id, target.id));
      }
    }
  }
}

export async function getNotificationPrefs(userId: string) {
  const [row] = await db.select().from(notificationPref).where(eq(notificationPref.userId, userId));
  return {
    disabledPush: row?.disabledPush ?? [],
    quietStart: row?.quietStart ?? null,
    quietEnd: row?.quietEnd ?? null,
  };
}

export async function saveNotificationPrefs(
  userId: string,
  values: { disabledPush: NotificationType[]; quietStart: number | null; quietEnd: number | null },
) {
  await db
    .insert(notificationPref)
    .values({ userId, ...values })
    .onConflictDoUpdate({ target: notificationPref.userId, set: values });
}

export async function savePushSubscription(
  userId: string,
  target: { endpoint: string; p256dh: string; auth: string },
) {
  // Un appareil partagé change de propriétaire avec le dernier joueur connecté
  await db
    .insert(pushSubscription)
    .values({ userId, ...target })
    .onConflictDoUpdate({
      target: pushSubscription.endpoint,
      set: { userId, p256dh: target.p256dh, auth: target.auth },
    });
}

export async function deletePushSubscription(userId: string, endpoint: string) {
  await db
    .delete(pushSubscription)
    .where(and(eq(pushSubscription.userId, userId), eq(pushSubscription.endpoint, endpoint)));
}
