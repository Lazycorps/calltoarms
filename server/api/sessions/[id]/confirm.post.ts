import { z } from "zod";
import { defineApi } from "~~/server/utils/api";
import { confirmSlot } from "~~/server/utils/services/sessionService";

export default defineApi(async ({ user, id, body }) => {
  await confirmSlot(user.id, id(), (await body(z.strictObject({ slotId: z.uuid() }))).slotId);
  return { ok: true };
});
