import { definePublicApi } from "~~/server/utils/api";
import { getGame } from "~~/server/utils/services/gameService";
import { toGameCard } from "~~/server/utils/services/visibilityService";

export default definePublicApi(async ({ event }) => {
  const row = await getGame({ slug: getRouterParam(event, "slug") ?? "" });
  return {
    ...toGameCard(row),
    summary: row.summary,
    genres: row.genres,
    platforms: row.platforms,
    multiplayer: row.multiplayer,
  };
});
