import { defineApi } from "~~/server/utils/api";
import { acceptFriend } from "~~/server/utils/services/friendService";

export default defineApi(async ({ user, id }) => {
  await acceptFriend(user.id, id());
  return { ok: true };
});
