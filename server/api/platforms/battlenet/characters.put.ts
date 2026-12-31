import { z } from "zod";
import { MAX_WOW_SHOWN, WOW_GAMES, WOW_REGIONS } from "#shared/types/api";
import { defineApi } from "~~/server/utils/api";
import { requestSync } from "~~/server/utils/services/platformService";
import { chooseCharacters } from "~~/server/utils/services/wowService";

const schema = z.object({
  characters: z
    .array(
      z.object({
        game: z.enum(WOW_GAMES),
        region: z.enum(WOW_REGIONS),
        characterId: z.number().int().positive(),
      }),
    )
    .max(MAX_WOW_SHOWN),
});

/** Personnages montrés sur le profil ; la synchronisation lit ensuite leur portrait et leur cote */
export default defineApi(async ({ user, body }) => {
  await chooseCharacters(user.id, (await body(schema)).characters);
  await requestSync(user.id, "battlenet");
  return { ok: true };
});
