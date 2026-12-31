import {
  battlenetConfigured,
  battlenetLoginUrl,
  newBattlenetState,
} from "~~/server/platforms/battlenet";
import { defineApi } from "~~/server/utils/api";
import { saveFlow } from "~~/server/utils/authSession";
import { baseUrl } from "~~/server/utils/config";
import { fail } from "~~/server/utils/errors";

export default defineApi(async ({ event, user }) => {
  if (!battlenetConfigured()) throw fail(503, "platform_unavailable");
  const state = newBattlenetState();
  await saveFlow(event, { battlenet: { state, userId: user.id } });
  return await sendRedirect(
    event,
    battlenetLoginUrl(state, `${baseUrl()}/api/platforms/battlenet/callback`),
  );
});
