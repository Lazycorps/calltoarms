import { definePublicApi } from "~~/server/utils/api";
import { openUserSession, takeFlow } from "~~/server/utils/authSession";
import { exchangeCode } from "~~/server/utils/logto";
import { resolveIdentity } from "~~/server/utils/services/userService";

export default definePublicApi(async ({ event }) => {
  const { code, state } = getQuery(event);
  const { oidc } = await takeFlow(event);
  if (!oidc || typeof code !== "string" || state !== oidc.state) {
    return await sendRedirect(event, "/?error=auth_failed");
  }
  try {
    const user = await resolveIdentity(await exchangeCode(code, oidc));
    await openUserSession(event, user.id, user.sessionEpoch);
    const target = user.username
      ? oidc.returnTo
      : `/welcome?returnTo=${encodeURIComponent(oidc.returnTo)}`;
    return await sendRedirect(event, target);
  } catch (error) {
    const reason = (error as { data?: { code?: string } }).data?.code ?? "auth_failed";
    if (reason === "auth_failed") console.error("[auth] connexion refusée", error);
    return await sendRedirect(event, `/?error=${reason}`);
  }
});
