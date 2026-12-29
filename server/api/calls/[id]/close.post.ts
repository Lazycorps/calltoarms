import { defineApi } from "~~/server/utils/api";
import { closeCall } from "~~/server/utils/services/callService";

export default defineApi(async ({ user, id }) => {
  await closeCall(user.id, id());
  return { ok: true };
});
