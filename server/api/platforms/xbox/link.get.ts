import { newXboxRequest, xboxConfigured, xboxLoginUrl } from "~~/server/platforms/xbox";
import { defineApi } from "~~/server/utils/api";
import { saveFlow } from "~~/server/utils/authSession";
import { baseUrl } from "~~/server/utils/config";
import { fail } from "~~/server/utils/errors";

export default defineApi(async ({ event, user }) => {
  if (!xboxConfigured()) throw fail(503, "platform_unavailable");
  const request = newXboxRequest();
  await saveFlow(event, { xbox: { ...request, userId: user.id } });
  return await sendRedirect(
    event,
    xboxLoginUrl(request, `${baseUrl()}/api/platforms/xbox/callback`),
  );
});
