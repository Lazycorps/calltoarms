import { sqlClient } from "~~/server/utils/drizzle";

export default defineEventHandler(async () => {
  await sqlClient`select 1`;
  return { ok: true };
});
