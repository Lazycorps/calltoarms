import { z } from "zod";
import { defineApi } from "~~/server/utils/api";
import { setFinished } from "~~/server/utils/services/libraryService";

const schema = z.object({ gameId: z.number().int().positive(), finished: z.boolean() });

export default defineApi(async ({ user, body }) => {
  const { gameId, finished } = await body(schema);
  await setFinished(user.id, gameId, finished);
  return { ok: true };
});
