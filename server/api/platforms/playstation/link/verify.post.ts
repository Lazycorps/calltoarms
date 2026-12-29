import { defineApi } from "~~/server/utils/api";
import { verifyPsnLink } from "~~/server/utils/services/psnLinkService";

export default defineApi(async ({ user }) => {
  await verifyPsnLink(user.id);
  return { ok: true };
});
