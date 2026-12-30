import { defineApi } from "~~/server/utils/api";
import { listMyCommunities } from "~~/server/utils/services/communityService";

export default defineApi(async ({ user }) => await listMyCommunities(user.id));
