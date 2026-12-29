import { sendNotification } from "web-push";

export interface PushMessage {
  title: string;
  body: string;
  url: string;
  tag: string;
}

export const vapidPublicKey = () => process.env.VAPID_PUBLIC_KEY || null;

export async function sendPush(
  target: { endpoint: string; p256dh: string; auth: string },
  message: PushMessage,
): Promise<"sent" | "gone" | "failed"> {
  const publicKey = vapidPublicKey();
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return "failed";
  try {
    await sendNotification(
      { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
      JSON.stringify(message),
      {
        TTL: 15 * 60,
        timeout: 10_000,
        vapidDetails: {
          subject: process.env.VAPID_SUBJECT || "mailto:contact@lazycorps.com",
          publicKey,
          privateKey,
        },
      },
    );
    return "sent";
  } catch (error) {
    const status = (error as { statusCode?: number }).statusCode;
    // Abonnement supprimé par le navigateur
    if (status === 404 || status === 410) return "gone";
    console.error("[push]", status ?? error);
    return "failed";
  }
}
