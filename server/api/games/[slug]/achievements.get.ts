import { z } from "zod";
import { defineApi } from "~~/server/utils/api";
import { getGameAchievements } from "~~/server/utils/services/achievementService";
import { getGame } from "~~/server/utils/services/gameService";
import { findLibraryOwner, toPlayerCard } from "~~/server/utils/services/visibilityService";

const schema = z.object({ with: z.string().max(40).optional() });

/** Mes succès sur un jeu, comparés à ceux d'un ami avec `?with=pseudo` */
export default defineApi(async ({ event, user, query }) => {
  const username = query(schema).with;
  const row = await getGame({ slug: getRouterParam(event, "slug") ?? "" });
  const friend = username ? await findLibraryOwner(user.id, { username }) : null;
  return {
    friend: friend && toPlayerCard(friend),
    sets: await getGameAchievements(user.id, row.id, friend?.id ?? null),
  };
});
