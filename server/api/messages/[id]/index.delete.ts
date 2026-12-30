import { defineApi } from "~~/server/utils/api";
import { deleteMessage } from "~~/server/utils/services/chatService";

export default defineApi(async ({ user, number }) => {
  await deleteMessage(user.id, number());
  return { ok: true };
});
