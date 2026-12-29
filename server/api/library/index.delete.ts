import { z } from "zod";
import { PLATFORMS } from "#shared/types/api";
import { defineApi } from "~~/server/utils/api";
import { removeManualGame } from "~~/server/utils/services/libraryService";

const schema = z.object({ gameId: z.number().int().positive(), platform: z.enum(PLATFORMS) });

export default defineApi(async ({ user, body }) => {
  const { gameId, platform } = await body(schema);
  await removeManualGame(user.id, gameId, platform);
  return { ok: true };
});
