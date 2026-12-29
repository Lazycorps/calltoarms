import { z } from "zod";
import { defineApi } from "~~/server/utils/api";
import { handleReport } from "~~/server/utils/services/moderationService";

const schema = z.strictObject({ status: z.enum(["resolved", "dismissed"]) });

export default defineApi(
  async ({ user, id, body }) => {
    await handleReport(user.id, id(), (await body(schema)).status);
    return { ok: true };
  },
  { admin: true },
);
