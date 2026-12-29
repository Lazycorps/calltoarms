import { closeUserSession, readUserSession } from "../utils/authSession";
import { getSessionUser, touchLastSeen } from "../utils/services/userService";

/** Renseigne `event.context.user` ; ce sont les routes (`defineApi`) qui exigent un compte */
export default defineEventHandler(async (event) => {
  if (!event.path.startsWith("/api/") || event.path.startsWith("/api/health")) return;
  const { userId, epoch } = await readUserSession(event);
  if (!userId || epoch === undefined) return;
  const user = await getSessionUser(userId, epoch);
  if (!user) {
    await closeUserSession(event);
    return;
  }
  event.context.user = user;
  await touchLastSeen(user);
});
