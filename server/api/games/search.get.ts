import { z } from "zod";
import { defineApi } from "~~/server/utils/api";
import { searchGames } from "~~/server/utils/services/gameService";

export default defineApi(async ({ user, query }) => {
  const { q } = query(z.object({ q: z.string().trim().min(2).max(80) }));
  return await searchGames(user.id, q);
});
