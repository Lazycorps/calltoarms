import { defineApi } from "~~/server/utils/api";
import { listBans } from "~~/server/utils/services/communityService";

export default defineApi(
  async ({ user, event }) => await listBans(user.id, getRouterParam(event, "slug") ?? ""),
);
