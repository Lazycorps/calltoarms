import { defineApi } from "~~/server/utils/api";
import { markNotificationsRead } from "~~/server/utils/services/notificationService";

export default defineApi(async ({ user }) => {
  await markNotificationsRead(user.id);
  return { ok: true };
});
