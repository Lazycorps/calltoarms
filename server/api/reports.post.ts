import { z } from "zod";
import { REPORT_REASONS, optionalText } from "#shared/utils/validation";
import { defineApi } from "~~/server/utils/api";
import { createReport } from "~~/server/utils/services/moderationService";

const schema = z.strictObject({
  targetUserId: z.uuid(),
  reason: z.enum(REPORT_REASONS),
  details: optionalText(1000),
});

export default defineApi(async ({ user, body }) => {
  await createReport(user.id, await body(schema));
  return { ok: true };
});
