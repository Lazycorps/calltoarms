import { defineApi } from "~~/server/utils/api";
import { deleteCommunity } from "~~/server/utils/services/communityService";

export default defineApi(async ({ user, event }) => {
  await deleteCommunity(user.id, getRouterParam(event, "slug") ?? "");
  return { ok: true };
});
