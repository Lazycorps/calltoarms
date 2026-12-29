import { defineApi } from "~~/server/utils/api";
import { getLibrary } from "~~/server/utils/services/gameService";
import {
  findVisiblePlayer,
  getFriendsPresence,
  getOwnPresence,
  getRelation,
  toPlayerCard,
} from "~~/server/utils/services/visibilityService";

/** Profil d'un joueur ; bibliothèque et présence selon l'amitié et ses réglages */
export default defineApi(async ({ event, user }) => {
  const player = await findVisiblePlayer(user.id, {
    username: getRouterParam(event, "username") ?? "",
  });
  const relation = await getRelation(user.id, player.id);
  const isSelf = relation === "self";
  const seesLibrary = isSelf || (relation === "friend" && player.libraryVisibility === "friends");
  return {
    ...toPlayerCard(player),
    bio: player.bio,
    memberSince: player.createdAt.toISOString(),
    relation,
    presence: isSelf
      ? await getOwnPresence(player.id)
      : ((await getFriendsPresence(user.id)).get(player.id) ?? null),
    library: seesLibrary ? await getLibrary(player.id) : null,
  };
});
