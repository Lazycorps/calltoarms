import { defineApi } from "~~/server/utils/api";
import { unlinkPlatform } from "~~/server/utils/services/platformService";

export default defineApi(async ({ user }) => {
  await unlinkPlatform(user.id, "steam");
  return { ok: true };
});
