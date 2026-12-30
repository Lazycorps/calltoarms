import { z } from "zod";
import { defineApi } from "~~/server/utils/api";
import { discoverCommunities } from "~~/server/utils/services/communityService";

const schema = z.object({
  q: z.string().trim().max(50).optional(),
  gameId: z.coerce.number().int().positive().optional(),
});

export default defineApi(
  async ({ user, query }) => await discoverCommunities(user.id, query(schema)),
);
