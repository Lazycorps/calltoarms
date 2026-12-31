import { and, eq } from "drizzle-orm";
import type { MyGameDTO } from "#shared/types/api";
import { mute } from "~~/server/database/schema";
import { defineApi } from "~~/server/utils/api";
import { db } from "~~/server/utils/drizzle";
import { getGame, getGameChoice } from "~~/server/utils/services/gameService";
import { getJournal } from "~~/server/utils/services/journalService";
import { getGameFriends, getLibrary } from "~~/server/utils/services/libraryService";

/** Ce qui concerne le joueur connecté sur la fiche d'un jeu */
export default defineApi(async ({ event, user }): Promise<MyGameDTO> => {
  const row = await getGame({ slug: getRouterParam(event, "slug") ?? "" });
  const [choice, friends, muted, library, journal] = await Promise.all([
    getGameChoice(user.id, row),
    getGameFriends(user.id, row.id),
    db
      .select({ id: mute.id })
      .from(mute)
      .where(and(eq(mute.userId, user.id), eq(mute.gameId, row.id))),
    getLibrary(user.id),
    getJournal(user, true, null, row.id),
  ]);
  return {
    ...choice,
    muted: muted.length > 0,
    friends,
    mine: library.find((entry) => entry.id === row.id) ?? null,
    journal: journal.entries,
  };
});
