import { verifySteamLogin } from "~~/server/platforms/steam";
import { defineApi } from "~~/server/utils/api";
import { takeFlow } from "~~/server/utils/authSession";
import { baseUrl } from "~~/server/utils/config";
import { linkSteam } from "~~/server/utils/services/platformService";

export default defineApi(async ({ event, user }) => {
  const { steam } = await takeFlow(event);
  const query = getQuery(event);
  const done = (result: string) => sendRedirect(event, `/settings?steam=${result}`);
  if (!steam || steam.userId !== user.id || query.state !== steam.state)
    return await done("failed");
  const steamId = await verifySteamLogin(
    query,
    `${baseUrl()}/api/platforms/steam/callback?state=${steam.state}`,
  );
  if (!steamId) return await done("failed");
  try {
    await linkSteam(user.id, steamId);
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode === 409) return await done("taken");
    throw error;
  }
  return await done("linked");
});
