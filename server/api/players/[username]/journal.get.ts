import { z } from "zod";
import { defineApi } from "~~/server/utils/api";
import { getJournal } from "~~/server/utils/services/journalService";
import { findLibraryOwner } from "~~/server/utils/services/visibilityService";

const schema = z.object({ before: z.iso.date().optional() });

export default defineApi(async ({ event, user, query }) => {
  const { before } = query(schema);
  const player = await findLibraryOwner(user.id, {
    username: getRouterParam(event, "username") ?? "",
  });
  return await getJournal(player, player.id === user.id, before ?? null);
});
