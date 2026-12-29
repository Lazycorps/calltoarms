import { defineApi } from "~~/server/utils/api";
import { compareLibraries } from "~~/server/utils/services/libraryService";

export default defineApi(
  async ({ event, user }) =>
    await compareLibraries(user.id, getRouterParam(event, "username") ?? ""),
);
