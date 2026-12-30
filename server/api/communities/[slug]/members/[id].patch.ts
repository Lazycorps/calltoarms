import { z } from "zod";
import { defineApi } from "~~/server/utils/api";
import { setRole } from "~~/server/utils/services/communityService";

const schema = z.strictObject({ role: z.enum(["owner", "moderator", "member"]) });

export default defineApi(async ({ user, event, id, body }) => {
  await setRole(user.id, getRouterParam(event, "slug") ?? "", id(), (await body(schema)).role);
  return { ok: true };
});
