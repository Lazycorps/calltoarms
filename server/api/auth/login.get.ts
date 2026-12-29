import { definePublicApi } from "~~/server/utils/api";
import { saveFlow } from "~~/server/utils/authSession";
import { authorizationUrl, createOidcRequest, safeReturnTo } from "~~/server/utils/logto";

export default definePublicApi(async ({ event }) => {
  const { returnTo, provider } = getQuery(event);
  const request = createOidcRequest(safeReturnTo(returnTo));
  await saveFlow(event, { oidc: request });
  return await sendRedirect(
    event,
    authorizationUrl(request, provider === "discord" ? "discord" : undefined),
  );
});
