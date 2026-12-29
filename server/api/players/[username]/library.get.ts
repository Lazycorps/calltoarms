import { defineApi } from "~~/server/utils/api";
import { getLibraryHub } from "~~/server/utils/services/libraryService";

export default defineApi(
  async ({ event, user }) => await getLibraryHub(user.id, getRouterParam(event, "username") ?? ""),
);
