import { defineApi } from "~~/server/utils/api";
import { deleteChannel } from "~~/server/utils/services/chatService";

export default defineApi(async ({ user, id }) => {
  await deleteChannel(user.id, id());
  return { ok: true };
});
