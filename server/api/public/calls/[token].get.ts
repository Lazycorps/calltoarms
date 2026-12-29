import { definePublicApi } from "~~/server/utils/api";
import { getCallPreview } from "~~/server/utils/services/callService";

export default definePublicApi(
  async ({ event, viewer }) =>
    await getCallPreview(getRouterParam(event, "token") ?? "", viewer?.id),
);
