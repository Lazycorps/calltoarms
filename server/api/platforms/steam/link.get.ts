import { randomBytes } from "node:crypto";
import { steamConfigured, steamLoginUrl } from "~~/server/platforms/steam";
import { defineApi } from "~~/server/utils/api";
import { saveFlow } from "~~/server/utils/authSession";
import { baseUrl } from "~~/server/utils/config";
import { fail } from "~~/server/utils/errors";

export default defineApi(async ({ event, user }) => {
  if (!steamConfigured()) throw fail(503, "platform_unavailable");
  const state = randomBytes(24).toString("base64url");
  await saveFlow(event, { steam: { state, userId: user.id } });
  const returnTo = `${baseUrl()}/api/platforms/steam/callback?state=${state}`;
  return await sendRedirect(event, steamLoginUrl(returnTo, baseUrl()));
});
