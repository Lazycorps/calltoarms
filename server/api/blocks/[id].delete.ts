import { defineApi } from "~~/server/utils/api";
import { unblockPlayer } from "~~/server/utils/services/friendService";

export default defineApi(async ({ user, id }) => {
  await unblockPlayer(user.id, id());
  return { ok: true };
});
