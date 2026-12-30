import { z } from "zod";
import { optionalText } from "#shared/utils/validation";
import { defineApi } from "~~/server/utils/api";
import { createSession } from "~~/server/utils/services/sessionService";

const schema = z.strictObject({
  gameId: z.int().positive(),
  title: optionalText(80),
  description: optionalText(1000),
  durationMinutes: z.int().min(15).max(1440),
  maxPlayers: z.int().min(2).max(100).nullable(),
  slots: z.array(z.coerce.date()).min(1).max(8),
  inviteeIds: z.array(z.uuid()).max(100),
  community: z.string().max(80).nullish(),
});

export default defineApi(async ({ user, body }) => ({
  id: await createSession(user.id, await body(schema)),
}));
