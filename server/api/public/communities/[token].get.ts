import { definePublicApi } from "~~/server/utils/api";
import { getCommunityPreview } from "~~/server/utils/services/communityService";

export default definePublicApi(
  async ({ event, viewer }) =>
    await getCommunityPreview(getRouterParam(event, "token") ?? "", viewer?.id),
);
