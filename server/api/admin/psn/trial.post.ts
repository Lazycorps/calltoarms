import { z } from "zod";
import { defineApi } from "~~/server/utils/api";
import { tryPsnPlayer } from "~~/server/utils/services/psnAccountService";

const schema = z.strictObject({
  onlineId: z
    .string()
    .trim()
    .regex(/^[A-Za-z][\w-]{2,15}$/),
});

export default defineApi(async ({ body }) => tryPsnPlayer((await body(schema)).onlineId), {
  admin: true,
});
