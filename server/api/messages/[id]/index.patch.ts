import { z } from "zod";
import { messageContent } from "#shared/utils/validation";
import { defineApi } from "~~/server/utils/api";
import { editMessage } from "~~/server/utils/services/chatService";

const schema = z.strictObject({ content: messageContent });

export default defineApi(async ({ user, number, body }) => {
  await editMessage(user.id, number(), (await body(schema)).content);
  return { ok: true };
});
