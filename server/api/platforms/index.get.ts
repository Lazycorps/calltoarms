import { steamConfigured } from "~~/server/platforms/steam";
import { defineApi } from "~~/server/utils/api";
import { listPlatformAccounts } from "~~/server/utils/services/platformService";

export default defineApi(async ({ user }) => ({
  steamAvailable: steamConfigured(),
  accounts: await listPlatformAccounts(user.id),
}));
