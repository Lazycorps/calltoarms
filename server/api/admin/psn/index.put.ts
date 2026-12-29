import { z } from "zod";
import { defineApi } from "~~/server/utils/api";
import { getPsnAccount, savePsnAccount } from "~~/server/utils/services/psnAccountService";

/** Accepte aussi la réponse entière de Sony : {"npsso":"…"} */
const schema = z.strictObject({
  npsso: z
    .string()
    .max(500)
    .transform((value) => /"npsso"\s*:\s*"([^"]+)"/.exec(value)?.[1] ?? value.trim())
    .pipe(z.string().regex(/^[\w-]{20,200}$/)),
});

export default defineApi(
  async ({ user, body }) => {
    await savePsnAccount(user.id, (await body(schema)).npsso);
    return await getPsnAccount();
  },
  { admin: true },
);
