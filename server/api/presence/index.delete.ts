import { defineApi } from "~~/server/utils/api";
import { clearAvailable } from "~~/server/utils/services/presenceService";

export default defineApi(async ({ user }) => {
  await clearAvailable(user.id);
  return { ok: true };
});
