import { defineApi } from "~~/server/utils/api";
import { getCommunity } from "~~/server/utils/services/communityService";

export default defineApi(
  async ({ user, event }) => await getCommunity(user.id, getRouterParam(event, "slug") ?? ""),
);
