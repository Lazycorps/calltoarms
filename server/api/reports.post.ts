import { z } from "zod";
import { REPORT_REASONS, optionalText, reportSubject } from "#shared/utils/validation";
import { defineApi } from "~~/server/utils/api";
import { createReport } from "~~/server/utils/services/moderationService";

const schema = z.strictObject({
  subject: reportSubject,
  reason: z.enum(REPORT_REASONS),
  details: optionalText(1000),
});

export default defineApi(async ({ user, body }) => {
  await createReport(user.id, await body(schema));
  return { ok: true };
});
