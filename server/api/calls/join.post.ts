import { z } from "zod";
import { defineApi } from "~~/server/utils/api";
import { respondToCall } from "~~/server/utils/services/callService";

const schema = z.strictObject({
  token: z.string().min(8).max(40),
  response: z.enum(["joining", "soon", "declined"]),
});

/** Réponse depuis un lien partagé, sans être ami avec l'hôte */
export default defineApi(async ({ user, body }) => {
  const { token, response } = await body(schema);
  return { id: await respondToCall(user.id, { token }, response) };
});
