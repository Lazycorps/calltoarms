import { defineApi } from "~~/server/utils/api";
import { unban } from "~~/server/utils/services/communityService";

export default defineApi(async ({ user, event, id }) => {
  await unban(user.id, getRouterParam(event, "slug") ?? "", id());
  return { ok: true };
});
