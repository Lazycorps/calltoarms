import { definePublicApi } from "~~/server/utils/api";
import {
  findVisiblePlayer,
  getRelation,
  toPlayerCard,
} from "~~/server/utils/services/visibilityService";

/** UUID nul : visiteur sans compte, donc sans blocage */
const ANONYMOUS = "00000000-0000-0000-0000-000000000000";

export default definePublicApi(async ({ event, viewer }) => {
  const player = await findVisiblePlayer(viewer?.id ?? ANONYMOUS, {
    friendCode: getRouterParam(event, "code") ?? "",
  });
  return {
    player: toPlayerCard(player),
    relation: viewer ? await getRelation(viewer.id, player.id) : ("none" as const),
  };
});
