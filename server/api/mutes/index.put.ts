import { z } from "zod";
import { defineApi } from "~~/server/utils/api";
import { setMute } from "~~/server/utils/services/friendService";
import { getGame } from "~~/server/utils/services/gameService";
import { findVisiblePlayer } from "~~/server/utils/services/visibilityService";

const schema = z.union([
  z.strictObject({ mutedUserId: z.uuid(), muted: z.boolean() }),
  z.strictObject({ gameId: z.int().positive(), muted: z.boolean() }),
]);

export default defineApi(async ({ user, body }) => {
  const { muted, ...target } = await body(schema);
  if ("gameId" in target) await getGame({ id: target.gameId });
  else await findVisiblePlayer(user.id, { id: target.mutedUserId });
  await setMute(user.id, target, muted);
  return { ok: true };
});
