import { defineApi } from "~~/server/utils/api";
import { cancelSession } from "~~/server/utils/services/sessionService";

export default defineApi(async ({ user, id }) => {
  await cancelSession(user.id, id());
  return { ok: true };
});
