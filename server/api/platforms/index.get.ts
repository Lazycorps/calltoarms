import { availablePlatforms } from "~~/server/platforms";
import { defineApi } from "~~/server/utils/api";
import { listPlatformAccounts } from "~~/server/utils/services/platformService";

export default defineApi(async ({ user }) => ({
  available: availablePlatforms(),
  accounts: await listPlatformAccounts(user.id),
}));
