import { z } from "zod";
import { COMMUNITY_NOTIFY } from "#shared/types/api";
import { defineApi } from "~~/server/utils/api";
import { saveMembership } from "~~/server/utils/services/communityService";

const schema = z
  .strictObject({ showPresence: z.boolean(), notify: z.enum(COMMUNITY_NOTIFY) })
  .partial()
  .refine((changes) => Object.keys(changes).length > 0);

export default defineApi(async ({ user, event, body }) => {
  await saveMembership(user.id, getRouterParam(event, "slug") ?? "", await body(schema));
  return { ok: true };
});
