import { defineApi } from "~~/server/utils/api";
import { removeMember } from "~~/server/utils/services/communityService";

export default defineApi(async ({ user, event, id }) => {
  await removeMember(user.id, getRouterParam(event, "slug") ?? "", id(), false);
  return { ok: true };
});
