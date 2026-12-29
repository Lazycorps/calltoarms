import { defineApi } from "~~/server/utils/api";
import { listNotifications } from "~~/server/utils/services/notificationService";

export default defineApi(async ({ user }) => await listNotifications(user.id));
