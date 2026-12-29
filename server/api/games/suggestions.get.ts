import { defineApi } from "~~/server/utils/api";
import { getSuggestions } from "~~/server/utils/services/gameService";

export default defineApi(async ({ user }) => await getSuggestions(user.id));
