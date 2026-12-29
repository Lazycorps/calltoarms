import { z } from "zod";
import { defineApi } from "~~/server/utils/api";
import { deletePushSubscription } from "~~/server/utils/services/notificationService";

export default defineApi(async ({ user, body }) => {
  await deletePushSubscription(user.id, (await body(z.object({ endpoint: z.string() }))).endpoint);
  return { ok: true };
});
