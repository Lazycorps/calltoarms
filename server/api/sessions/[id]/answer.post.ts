import { z } from "zod";
import { defineApi } from "~~/server/utils/api";
import { answerSession } from "~~/server/utils/services/sessionService";

const schema = z.strictObject({ status: z.enum(["going", "declined"]) });

export default defineApi(async ({ user, id, body }) => {
  await answerSession(user.id, id(), (await body(schema)).status);
  return { ok: true };
});
