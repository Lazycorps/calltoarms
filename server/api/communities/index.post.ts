import { communityFields } from "#shared/utils/validation";
import { defineApi } from "~~/server/utils/api";
import { createCommunity } from "~~/server/utils/services/communityService";

export default defineApi(async ({ user, body }) => ({
  slug: await createCommunity(user.id, await body(communityFields)),
}));
