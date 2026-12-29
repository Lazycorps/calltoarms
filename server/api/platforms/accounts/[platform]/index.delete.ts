import { z } from "zod";
import { LINKED_PLATFORMS } from "#shared/types/api";
import { defineApi } from "~~/server/utils/api";
import { unlinkPlatform } from "~~/server/utils/services/platformService";

/** Sans valeur par défaut : effacer ou garder doit être un choix explicite */
const schema = z.object({ keep: z.boolean() });

export default defineApi(async ({ event, user, body }) => {
  const platform = z.enum(LINKED_PLATFORMS).parse(getRouterParam(event, "platform"));
  await unlinkPlatform(user.id, platform, (await body(schema)).keep);
  return { ok: true };
});
