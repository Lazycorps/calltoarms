import { defineApi } from "~~/server/utils/api";
import { getMessage } from "~~/server/utils/services/chatService";

export default defineApi(async ({ user, number }) => await getMessage(user.id, number()));
