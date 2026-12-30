import { z } from "zod";
import { defineApi } from "~~/server/utils/api";
import { listMessages } from "~~/server/utils/services/chatService";

const schema = z.object({
  before: z.coerce.number().int().positive().optional(),
  after: z.coerce.number().int().min(0).optional(),
});

export default defineApi(
  async ({ user, id, query }) => await listMessages(user.id, id(), query(schema)),
);
