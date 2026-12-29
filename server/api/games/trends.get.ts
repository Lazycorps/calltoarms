import { defineApi } from "~~/server/utils/api";
import { getTrendingChoices } from "~~/server/utils/services/gameService";

export default defineApi(async ({ user }) => await getTrendingChoices(user.id, 48));
