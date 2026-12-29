import { and, eq } from "drizzle-orm";
import { mute, user as userTable } from "~~/server/database/schema";
import { defineApi } from "~~/server/utils/api";
import { db } from "~~/server/utils/drizzle";
import { getFriendOwnerIds, getGame, getGameChoice } from "~~/server/utils/services/gameService";
import { getLibrary } from "~~/server/utils/services/libraryService";
import { playerColumns, toPlayerCard } from "~~/server/utils/services/visibilityService";
import { inArray } from "drizzle-orm";

/** Ce qui concerne le joueur connecté sur la fiche d'un jeu */
export default defineApi(async ({ event, user }) => {
  const row = await getGame({ slug: getRouterParam(event, "slug") ?? "" });
  const ownerIds = await getFriendOwnerIds(user.id, row.id);
  const [choice, owners, muted, library] = await Promise.all([
    getGameChoice(user.id, row),
    ownerIds.length
      ? db.select(playerColumns).from(userTable).where(inArray(userTable.id, ownerIds))
      : [],
    db
      .select({ id: mute.id })
      .from(mute)
      .where(and(eq(mute.userId, user.id), eq(mute.gameId, row.id))),
    getLibrary(user.id),
  ]);
  return {
    ...choice,
    muted: muted.length > 0,
    friends: owners.map(toPlayerCard),
    mine: library.find((entry) => entry.id === row.id) ?? null,
  };
});
