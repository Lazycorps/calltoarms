import { defineApi } from "~~/server/utils/api";
import { joinCommunity } from "~~/server/utils/services/communityService";

export default defineApi(async ({ user, event }) => ({
  slug: await joinCommunity(user.id, { slug: getRouterParam(event, "slug") ?? "" }),
}));
