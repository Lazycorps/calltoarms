import { defineApi } from "~~/server/utils/api";
import { renewInvite } from "~~/server/utils/services/communityService";

/** Nouveau lien d'invitation ; l'ancien ne marche plus */
export default defineApi(async ({ user, event }) => {
  await renewInvite(user.id, getRouterParam(event, "slug") ?? "");
  return { ok: true };
});
