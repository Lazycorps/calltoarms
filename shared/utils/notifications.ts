import type { NotificationData, NotificationType } from "../types/api";

/** Clé de traduction, sous `notifications.` */
export function notificationTextKey(type: NotificationType, data: NotificationData): string {
  return type === "call_response" ? `call_response_${data.response ?? "joining"}` : type;
}

export function notificationLink(type: NotificationType, data: NotificationData): string {
  if (data.callId) return `/calls/${data.callId}`;
  if (data.sessionId) return `/sessions/${data.sessionId}`;
  if (data.communityToken) return `/i/${data.communityToken}`;
  if (type === "psn_expiring") return "/admin";
  return type.startsWith("friend") ? "/friends" : "/home";
}
