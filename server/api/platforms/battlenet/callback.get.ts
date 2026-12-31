import { BattlenetLinkError, finishBattlenetLogin } from "~~/server/platforms/battlenet";
import { defineApi } from "~~/server/utils/api";
import { takeFlow } from "~~/server/utils/authSession";
import { baseUrl } from "~~/server/utils/config";
import { linkAccount } from "~~/server/utils/services/platformService";
import { saveCharacters } from "~~/server/utils/services/wowService";

export default defineApi(async ({ event, user }) => {
  const { battlenet } = await takeFlow(event);
  const query = getQuery(event);
  const done = (result: string) =>
    sendRedirect(event, `/settings?platform=battlenet&result=${result}`);
  if (
    !battlenet ||
    battlenet.userId !== user.id ||
    query.state !== battlenet.state ||
    typeof query.code !== "string"
  ) {
    return await done("failed");
  }
  try {
    const { profile, ...login } = await finishBattlenetLogin(
      query.code,
      `${baseUrl()}/api/platforms/battlenet/callback`,
    );
    await linkAccount(user.id, "battlenet", profile, {
      alongside: (tx) => saveCharacters(tx, user.id, login),
    });
  } catch (error) {
    if (error instanceof BattlenetLinkError) return await done(error.code);
    const code = (error as { data?: { code?: string } }).data?.code;
    if (code === "platform_already_linked") return await done("taken");
    if (code === "platform_other_account") return await done("other");
    console.error("[battlenet] liaison", (error as Error).message);
    return await done("failed");
  }
  return await done("linked");
});
