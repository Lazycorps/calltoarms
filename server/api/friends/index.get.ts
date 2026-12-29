import { defineApi } from "~~/server/utils/api";
import { listFriends, listRequests } from "~~/server/utils/services/friendService";

export default defineApi(async ({ user }) => {
  const [friends, requests] = await Promise.all([listFriends(user.id), listRequests(user.id)]);
  return { friends, ...requests };
});
