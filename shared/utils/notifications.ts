import type { NotificationData, NotificationType } from "../types/api";

/** Clé de traduction, sous `notifications.` */
export function notificationTextKey(type: NotificationType, data: NotificationData): string {
  return type === "call_response" ? `call_response_${data.response ?? "joining"}` : type;
}

export function notificationLink(type: NotificationType, data: NotificationData): string {
  if (data.callId) return `/calls/${data.callId}`;
  if (data.sessionId) return `/sessions/${data.sessionId}`;
  return type.startsWith("friend") ? "/friends" : "/home";
}
