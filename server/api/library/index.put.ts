import { z } from "zod";
import { PLATFORMS } from "#shared/types/api";
import { defineApi } from "~~/server/utils/api";
import { addManualGame } from "~~/server/utils/services/libraryService";

const schema = z.object({
  gameId: z.number().int().positive(),
  platform: z.enum(PLATFORMS),
  playtimeMinutes: z.number().int().min(0).max(6_000_000),
});

export default defineApi(async ({ user, body }) => {
  await addManualGame(user.id, await body(schema));
  return { ok: true };
});
