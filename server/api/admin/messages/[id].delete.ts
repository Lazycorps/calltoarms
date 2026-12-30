import { defineApi } from "~~/server/utils/api";
import { removeReportedMessage } from "~~/server/utils/services/moderationService";

export default defineApi(
  async ({ user, number }) => {
    await removeReportedMessage(user.id, number());
    return { ok: true };
  },
  { admin: true },
);
