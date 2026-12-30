import { communityFields } from "#shared/utils/validation";
import { defineApi } from "~~/server/utils/api";
import { updateCommunity } from "~~/server/utils/services/communityService";

export default defineApi(async ({ user, event, body }) => {
  await updateCommunity(user.id, getRouterParam(event, "slug") ?? "", await body(communityFields));
  return { ok: true };
});
