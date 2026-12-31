import { XboxLinkError, finishXboxLogin } from "~~/server/platforms/xbox";
import { defineApi } from "~~/server/utils/api";
import { takeFlow } from "~~/server/utils/authSession";
import { baseUrl } from "~~/server/utils/config";
import { linkAccount } from "~~/server/utils/services/platformService";

export default defineApi(async ({ event, user }) => {
  const { xbox } = await takeFlow(event);
  const query = getQuery(event);
  const done = (result: string) => sendRedirect(event, `/settings?platform=xbox&result=${result}`);
  if (
    !xbox ||
    xbox.userId !== user.id ||
    query.state !== xbox.state ||
    typeof query.code !== "string"
  ) {
    return await done("failed");
  }
  try {
    const { profile, credentials } = await finishXboxLogin(
      query.code,
      xbox,
      `${baseUrl()}/api/platforms/xbox/callback`,
    );
    await linkAccount(user.id, "xbox", profile, { credentials });
  } catch (error) {
    if (error instanceof XboxLinkError) return await done(error.code);
    const code = (error as { data?: { code?: string } }).data?.code;
    if (code === "platform_already_linked") return await done("taken");
    if (code === "platform_other_account") return await done("other");
    console.error("[xbox] liaison", (error as Error).message);
    return await done("failed");
  }
  return await done("linked");
});
