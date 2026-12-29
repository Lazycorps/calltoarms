import { defineApi } from "~~/server/utils/api";
import { blockPlayer } from "~~/server/utils/services/friendService";

export default defineApi(async ({ user, id }) => {
  await blockPlayer(user.id, id());
  return { ok: true };
});
