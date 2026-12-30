import { defineApi } from "~~/server/utils/api";
import { leaveCommunity } from "~~/server/utils/services/communityService";

export default defineApi(async ({ user, event }) => {
  await leaveCommunity(user.id, getRouterParam(event, "slug") ?? "");
  return { ok: true };
});
