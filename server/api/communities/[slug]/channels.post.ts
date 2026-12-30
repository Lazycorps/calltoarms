import { channelFields } from "#shared/utils/validation";
import { defineApi } from "~~/server/utils/api";
import { createChannel } from "~~/server/utils/services/chatService";

export default defineApi(async ({ user, event, body }) => ({
  id: await createChannel(
    user.id,
    getRouterParam(event, "slug") ?? "",
    (await body(channelFields)).name,
  ),
}));
