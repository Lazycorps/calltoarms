import { defineApi } from "~~/server/utils/api";
import {
  listAvailablePlatforms,
  listPlatformAccounts,
} from "~~/server/utils/services/platformService";
import { getPsnLink } from "~~/server/utils/services/psnLinkService";

export default defineApi(async ({ user }) => ({
  available: await listAvailablePlatforms(),
  accounts: await listPlatformAccounts(user.id),
  /** Liaison PlayStation commencée, code pas encore vérifié */
  psnLink: await getPsnLink(user.id),
}));
