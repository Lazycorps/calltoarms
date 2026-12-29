import { z } from "zod";
import { defineApi } from "~~/server/utils/api";
import { voteForSlots } from "~~/server/utils/services/sessionService";

const schema = z.strictObject({
  votes: z
    .array(z.strictObject({ slotId: z.uuid(), vote: z.enum(["yes", "maybe", "no"]) }))
    .min(1)
    .max(8),
});

export default defineApi(async ({ user, id, body }) => {
  await voteForSlots(user.id, id(), (await body(schema)).votes);
  return { ok: true };
});
