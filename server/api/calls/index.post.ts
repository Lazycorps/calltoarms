import { z } from "zod";
import { optionalText } from "#shared/utils/validation";
import { defineApi } from "~~/server/utils/api";
import { createCall } from "~~/server/utils/services/callService";

const schema = z.strictObject({
  gameId: z.int().positive(),
  message: optionalText(280),
  slots: z.int().min(1).max(99).nullable(),
  minutes: z.int().min(15).max(720),
  audience: z.enum(["all", "selected", "owners", "community"]),
  recipientIds: z.array(z.uuid()).max(500).default([]),
  community: z.string().max(80).nullish(),
});

export default defineApi(async ({ user, body }) => ({
  id: await createCall(user.id, await body(schema)),
}));
