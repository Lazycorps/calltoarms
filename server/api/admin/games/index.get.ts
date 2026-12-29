import { defineApi } from "~~/server/utils/api";
import { listUnmatchedGames } from "~~/server/utils/services/gameService";

/** Jeux importés que le catalogue IGDB n'a pas reconnus */
export default defineApi(async () => await listUnmatchedGames(), { admin: true });
