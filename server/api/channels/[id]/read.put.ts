import { z } from "zod";
import { defineApi } from "~~/server/utils/api";
import { markRead } from "~~/server/utils/services/chatService";

const schema = z.strictObject({ messageId: z.int().positive() });

export default defineApi(async ({ user, id, body }) => {
  await markRead(user.id, id(), (await body(schema)).messageId);
  return { ok: true };
});
