import { z } from "zod";
import { defineApi } from "~~/server/utils/api";
import { joinCommunity } from "~~/server/utils/services/communityService";

const schema = z.strictObject({ token: z.string().min(8).max(40) });

/** Rejoindre par un lien d'invitation */
export default defineApi(async ({ user, body }) => ({
  slug: await joinCommunity(user.id, await body(schema)),
}));
