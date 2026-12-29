import { defineApi } from "~~/server/utils/api";
import { cancelPsnLink } from "~~/server/utils/services/psnLinkService";

export default defineApi(async ({ user }) => {
  await cancelPsnLink(user.id);
  return { ok: true };
});
