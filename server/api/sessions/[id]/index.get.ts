import { defineApi } from "~~/server/utils/api";
import { getPlannedSession } from "~~/server/utils/services/sessionService";

export default defineApi(async ({ user, id }) => await getPlannedSession(user.id, id()));
