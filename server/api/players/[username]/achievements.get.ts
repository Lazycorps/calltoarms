import { z } from "zod";
import { defineApi } from "~~/server/utils/api";
import { listHighlights } from "~~/server/utils/services/libraryService";
import { findLibraryOwner } from "~~/server/utils/services/visibilityService";

const LIMIT = 30;
const schema = z.object({
  by: z.enum(["recent", "rarest"]).default("recent"),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});

/** Tous les succès obtenus par un joueur, page par page */
export default defineApi(async ({ event, user, query }) => {
  const { by, offset } = query(schema);
  const player = await findLibraryOwner(user.id, {
    username: getRouterParam(event, "username") ?? "",
  });
  const items = await listHighlights(player.id, player.id === user.id, by, {
    limit: LIMIT + 1,
    offset,
  });
  return { items: items.slice(0, LIMIT), more: items.length > LIMIT };
});
