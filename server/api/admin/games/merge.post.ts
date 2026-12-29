import { z } from "zod";
import { defineApi } from "~~/server/utils/api";
import { fail } from "~~/server/utils/errors";
import { getGame, mergeGames } from "~~/server/utils/services/gameService";

const schema = z.strictObject({ fromId: z.int().positive(), toId: z.int().positive() });

export default defineApi(
  async ({ body }) => {
    const { fromId, toId } = await body(schema);
    const [from] = await Promise.all([getGame({ id: fromId }), getGame({ id: toId })]);
    // Seule une fiche provisoire peut disparaître
    if (from.igdbId !== null) throw fail(409, "game_already_matched");
    await mergeGames(fromId, toId);
    return { ok: true };
  },
  { admin: true },
);
