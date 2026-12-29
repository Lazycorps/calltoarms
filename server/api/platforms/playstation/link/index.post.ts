import { z } from "zod";
import { defineApi } from "~~/server/utils/api";
import { startPsnLink } from "~~/server/utils/services/psnLinkService";

/** Forme d'un pseudo PSN ; exclut « me », qui désigne le compte de Calltoarms */
const schema = z.strictObject({
  onlineId: z
    .string()
    .trim()
    .regex(/^[A-Za-z][\w-]{2,15}$/),
});

export default defineApi(async ({ user, body }) =>
  startPsnLink(user.id, (await body(schema)).onlineId),
);
