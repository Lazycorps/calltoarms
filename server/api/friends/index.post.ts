import { z } from "zod";
import { defineApi } from "~~/server/utils/api";
import { requestFriend } from "~~/server/utils/services/friendService";

const schema = z.union([
  z.strictObject({ id: z.uuid() }),
  z.strictObject({ friendCode: z.string().min(8).max(40) }),
]);

export default defineApi(async ({ user, body }) => ({
  status: await requestFriend(user.id, await body(schema)),
}));
