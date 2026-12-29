import { z } from "zod";
import { defineApi } from "~~/server/utils/api";
import { respondToCall } from "~~/server/utils/services/callService";

const schema = z.strictObject({ response: z.enum(["joining", "soon", "declined"]) });

export default defineApi(async ({ user, id, body }) => {
  await respondToCall(user.id, { callId: id() }, (await body(schema)).response);
  return { ok: true };
});
