import { z } from "zod";
import { defineApi } from "~~/server/utils/api";
import { setSuspended } from "~~/server/utils/services/moderationService";

export default defineApi(
  async ({ user, id, body }) => {
    const { suspended } = await body(z.strictObject({ suspended: z.boolean() }));
    await setSuspended(user.id, id(), suspended);
    return { ok: true };
  },
  { admin: true },
);
