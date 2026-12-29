import { z } from "zod";
import { NOTIFICATION_TYPES } from "#shared/types/api";
import { defineApi } from "~~/server/utils/api";
import { saveNotificationPrefs } from "~~/server/utils/services/notificationService";

const minutes = z.int().min(0).max(1439).nullable();
const schema = z
  .strictObject({
    disabledPush: z.array(z.enum(NOTIFICATION_TYPES as [string, ...string[]])),
    quietStart: minutes,
    quietEnd: minutes,
  })
  .refine((value) => (value.quietStart === null) === (value.quietEnd === null));

export default defineApi(async ({ user, body }) => {
  const values = await body(schema);
  const disabledPush = NOTIFICATION_TYPES.filter((type) => values.disabledPush.includes(type));
  await saveNotificationPrefs(user.id, { ...values, disabledPush });
  return { ok: true };
});
