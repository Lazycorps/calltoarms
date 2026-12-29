import type { NotificationType } from "#shared/types/api";

export interface NotificationPrefs {
  disabledPush: NotificationType[];
  quietStart: number | null;
  quietEnd: number | null;
  pushKey: string | null;
}

/** Abonnement de cet appareil aux notifications push */
export function usePush() {
  const supported = ref(false);
  const denied = ref(false);
  const enabled = ref(false);
  const registration = () => navigator.serviceWorker.ready;

  async function refresh() {
    supported.value = "serviceWorker" in navigator && "PushManager" in window;
    if (!supported.value) return;
    denied.value = Notification.permission === "denied";
    enabled.value = Boolean(await (await registration()).pushManager.getSubscription());
  }
  async function enable(key: string) {
    if ((await Notification.requestPermission()) !== "granted") {
      denied.value = Notification.permission === "denied";
      return;
    }
    const subscription = await (
      await registration()
    ).pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    await $fetch("/api/push", { method: "POST", body: subscription.toJSON() });
    enabled.value = true;
  }
  async function disable() {
    const subscription = await (await registration()).pushManager.getSubscription();
    if (subscription) {
      await $fetch("/api/push", { method: "DELETE", body: { endpoint: subscription.endpoint } });
      await subscription.unsubscribe();
    }
    enabled.value = false;
  }
  return { supported, denied, enabled, refresh, enable, disable };
}
