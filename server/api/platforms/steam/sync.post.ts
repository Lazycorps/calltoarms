import { defineApi } from "~~/server/utils/api";
import { requestSteamSync } from "~~/server/utils/services/platformService";

export default defineApi(async ({ user }) => {
  await requestSteamSync(user.id);
  return { ok: true };
});
