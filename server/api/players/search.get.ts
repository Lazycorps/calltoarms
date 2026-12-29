import { z } from "zod";
import { defineApi } from "~~/server/utils/api";
import { searchPlayers } from "~~/server/utils/services/friendService";

export default defineApi(async ({ user, query }) => {
  const { q } = query(z.object({ q: z.string().trim().min(2).max(40) }));
  return await searchPlayers(user.id, q);
});
