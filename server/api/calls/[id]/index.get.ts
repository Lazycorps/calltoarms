import { defineApi } from "~~/server/utils/api";
import { getCall } from "~~/server/utils/services/callService";

export default defineApi(async ({ user, id }) => await getCall(user.id, id()));
