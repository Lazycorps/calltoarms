import { defineApi } from "~~/server/utils/api";
import { listBlocked } from "~~/server/utils/services/friendService";

export default defineApi(async ({ user }) => await listBlocked(user.id));
