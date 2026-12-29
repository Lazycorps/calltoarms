import { z } from "zod";
import { defineApi } from "~~/server/utils/api";
import { savePushSubscription } from "~~/server/utils/services/notificationService";
import { isPushEndpoint } from "#shared/utils/validation";

const schema = z.object({
  endpoint: z.string().max(1000).refine(isPushEndpoint),
  keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }),
});

export default defineApi(async ({ user, body }) => {
  const { endpoint, keys } = await body(schema);
  await savePushSubscription(user.id, { endpoint, ...keys });
  return { ok: true };
});
