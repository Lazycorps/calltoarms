import { defineApi } from "~~/server/utils/api";
import { getPlannedSession, toIcs } from "~~/server/utils/services/sessionService";

export default defineApi(async ({ event, user, id }) => {
  const ics = toIcs(await getPlannedSession(user.id, id()));
  setHeaders(event, {
    "Content-Type": "text/calendar; charset=utf-8",
    "Content-Disposition": 'attachment; filename="session.ics"',
  });
  return ics;
});
