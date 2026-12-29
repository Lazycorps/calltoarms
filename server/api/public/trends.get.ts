import { definePublicApi } from "~~/server/utils/api";
import { getTrending } from "~~/server/utils/services/gameService";

export default definePublicApi(async () => await getTrending(12));
