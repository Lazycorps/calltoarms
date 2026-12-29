import { z } from "zod";
import { optionalText } from "#shared/utils/validation";
import { defineApi } from "~~/server/utils/api";
import { setAvailable } from "~~/server/utils/services/presenceService";

const schema = z.strictObject({
  gameId: z.int().positive().nullable(),
  note: optionalText(120),
  minutes: z.int().min(15).max(720),
});

export default defineApi(async ({ user, body }) => {
  await setAvailable(user.id, await body(schema));
  return { ok: true };
});
