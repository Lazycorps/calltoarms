import { defineApi } from "~~/server/utils/api";
import { listActiveCalls } from "~~/server/utils/services/callService";

export default defineApi(async ({ user }) => await listActiveCalls(user.id));
