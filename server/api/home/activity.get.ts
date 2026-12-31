import { defineApi } from "~~/server/utils/api";
import { getHomeActivity } from "~~/server/utils/services/activityService";

/** La semaine des amis et des communautés, pour l'accueil */
export default defineApi(async ({ user }) => await getHomeActivity(user));
