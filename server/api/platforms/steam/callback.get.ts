import { fetchSteamProfiles, verifySteamLogin } from "~~/server/platforms/steam";
import { defineApi } from "~~/server/utils/api";
import { takeFlow } from "~~/server/utils/authSession";
import { baseUrl } from "~~/server/utils/config";
import { linkAccount } from "~~/server/utils/services/platformService";

export default defineApi(async ({ event, user }) => {
  const { steam } = await takeFlow(event);
  const query = getQuery(event);
  const done = (result: string) => sendRedirect(event, `/settings?platform=steam&result=${result}`);
  if (!steam || steam.userId !== user.id || query.state !== steam.state)
    return await done("failed");
  const steamId = await verifySteamLogin(
    query,
    `${baseUrl()}/api/platforms/steam/callback?state=${steam.state}`,
  );
  if (!steamId) return await done("failed");
  try {
    const [profile] = await fetchSteamProfiles([steamId]).catch(() => []);
    await linkAccount(user.id, "steam", {
      externalId: steamId,
      displayName: profile?.displayName ?? null,
      avatarUrl: profile?.avatarUrl ?? null,
      profileUrl: profile?.profileUrl ?? null,
    });
  } catch (error) {
    const code = (error as { data?: { code?: string } }).data?.code;
    if (code === "platform_already_linked") return await done("taken");
    if (code === "platform_other_account") return await done("other");
    throw error;
  }
  return await done("linked");
});
