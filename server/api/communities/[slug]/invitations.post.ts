import { z } from "zod";
import { defineApi } from "~~/server/utils/api";
import { inviteFriends } from "~~/server/utils/services/communityService";

const schema = z.strictObject({ friendIds: z.array(z.uuid()).min(1).max(50) });

export default defineApi(async ({ user, event, body }) => {
  await inviteFriends(user.id, getRouterParam(event, "slug") ?? "", (await body(schema)).friendIds);
  return { ok: true };
});
