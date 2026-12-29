import { defineApi } from "~~/server/utils/api";
import { removeFriend } from "~~/server/utils/services/friendService";

export default defineApi(async ({ user, id }) => {
  await removeFriend(user.id, id());
  return { ok: true };
});
