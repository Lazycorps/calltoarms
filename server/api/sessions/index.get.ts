import { defineApi } from "~~/server/utils/api";
import { listSessions } from "~~/server/utils/services/sessionService";

export default defineApi(async ({ user }) => await listSessions(user.id));
