import { z } from "zod";
import { defineApi } from "~~/server/utils/api";
import { closeUserSession } from "~~/server/utils/authSession";
import { fail } from "~~/server/utils/errors";
import { deleteUser } from "~~/server/utils/services/userService";

/** Suppression définitive, confirmée en recopiant le pseudo */
export default defineApi(
  async ({ event, user, body }) => {
    const { confirm } = await body(z.object({ confirm: z.string() }));
    if (user.username && confirm !== user.username) throw fail(400, "confirm_mismatch");
    await deleteUser(user.id);
    await closeUserSession(event);
    return { ok: true };
  },
  { onboarding: true },
);
