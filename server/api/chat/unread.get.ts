import { defineApi } from "~~/server/utils/api";
import { listUnread } from "~~/server/utils/services/chatService";

export default defineApi(async ({ user }) => await listUnread(user.id));
