import { z } from "zod";
import { REACTIONS } from "#shared/utils/chat";
import { defineApi } from "~~/server/utils/api";
import { react } from "~~/server/utils/services/chatService";

const schema = z.strictObject({ emoji: z.enum(REACTIONS), on: z.boolean() });

export default defineApi(async ({ user, number, body }) => {
  const { emoji, on } = await body(schema);
  await react(user.id, number(), emoji, on);
  return { ok: true };
});
