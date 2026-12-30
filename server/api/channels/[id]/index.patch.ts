import { channelFields } from "#shared/utils/validation";
import { defineApi } from "~~/server/utils/api";
import { renameChannel } from "~~/server/utils/services/chatService";

export default defineApi(async ({ user, id, body }) => {
  await renameChannel(user.id, id(), (await body(channelFields)).name);
  return { ok: true };
});
