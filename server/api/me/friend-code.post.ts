import { defineApi } from "~~/server/utils/api";
import { renewFriendCode } from "~~/server/utils/services/userService";

export default defineApi(async ({ user }) => ({ friendCode: await renewFriendCode(user.id) }));
