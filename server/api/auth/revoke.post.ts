import { defineApi } from "~~/server/utils/api";
import { closeUserSession } from "~~/server/utils/authSession";
import { endSessionUrl } from "~~/server/utils/logto";
import { revokeSessions } from "~~/server/utils/services/userService";

/** Déconnecte tous les appareils */
export default defineApi(async ({ event, user }) => {
  await revokeSessions(user.id);
  await closeUserSession(event);
  return { url: endSessionUrl() };
});
