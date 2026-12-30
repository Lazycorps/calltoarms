import { z } from "zod";
import { messageContent } from "#shared/utils/validation";
import { defineApi } from "~~/server/utils/api";
import { sendMessage } from "~~/server/utils/services/chatService";

const schema = z.strictObject({
  clientId: z.uuid(),
  content: messageContent,
  replyToId: z.int().positive().nullable(),
});

export default defineApi(async ({ user, id, body }) => ({
  id: await sendMessage(user.id, id(), await body(schema)),
}));
