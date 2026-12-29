import { z } from "zod";
import { defineApi } from "~~/server/utils/api";
import { getPsnAccount, setPsnEnabled } from "~~/server/utils/services/psnAccountService";

const schema = z.strictObject({ enabled: z.boolean() });

export default defineApi(
  async ({ user, body }) => {
    await setPsnEnabled(user.id, (await body(schema)).enabled);
    return await getPsnAccount();
  },
  { admin: true },
);
