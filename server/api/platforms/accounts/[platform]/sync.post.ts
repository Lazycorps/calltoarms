import { z } from "zod";
import { LINKED_PLATFORMS } from "#shared/types/api";
import { defineApi } from "~~/server/utils/api";
import { requestSync } from "~~/server/utils/services/platformService";

export default defineApi(async ({ event, user }) => {
  const platform = z.enum(LINKED_PLATFORMS).parse(getRouterParam(event, "platform"));
  await requestSync(user.id, platform);
  return { ok: true };
});
