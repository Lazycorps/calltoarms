import { defineApi } from "~~/server/utils/api";
import { vapidPublicKey } from "~~/server/utils/push";
import { getNotificationPrefs } from "~~/server/utils/services/notificationService";

export default defineApi(async ({ user }) => ({
  ...(await getNotificationPrefs(user.id)),
  pushKey: vapidPublicKey(),
}));
