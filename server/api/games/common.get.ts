import { z } from "zod";
import { defineApi } from "~~/server/utils/api";
import { getCommonGames } from "~~/server/utils/services/gameService";

const schema = z.object({
  with: z
    .string()
    .transform((value) => value.split(","))
    .pipe(z.array(z.uuid()).min(1).max(15)),
});

export default defineApi(
  async ({ user, query }) => await getCommonGames(user.id, query(schema).with),
);
